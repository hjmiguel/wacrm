-- Native Kiesse is the sole WhatsApp sender. This migration is inert until
-- a service-role administrator registers and enables a dedicated account.
begin;
create table public.kiesse_mirror_accounts (
  account_id uuid primary key references public.accounts(id) on delete cascade,
  phone_number_id text not null unique check (phone_number_id ~ '^[0-9]{5,32}$'),
  enabled boolean not null default false
);
alter table public.kiesse_mirror_accounts enable row level security;
revoke all on public.kiesse_mirror_accounts from public, anon, authenticated;
grant select, insert, update, delete on public.kiesse_mirror_accounts to service_role;

-- Use a common lock on both configuration paths to prevent enabling a
-- direct Meta sender and a mirror in the same account.
create function public.guard_kiesse_mirror_channel() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.account_id::text, 712026));
  if tg_table_name = 'kiesse_mirror_accounts' then
    if exists (select 1 from public.whatsapp_config where account_id = new.account_id) then
      raise exception 'mirror account must not have a WhatsApp configuration';
    end if;
  elsif exists (select 1 from public.kiesse_mirror_accounts where account_id = new.account_id) then
    raise exception 'direct WhatsApp configuration forbidden for mirror account';
  end if;
  return new;
end;
$$;
revoke all on function public.guard_kiesse_mirror_channel() from public, anon, authenticated;
create trigger kiesse_mirror_configuration_guard
  before insert or update on public.kiesse_mirror_accounts
  for each row execute function public.guard_kiesse_mirror_channel();
create trigger kiesse_whatsapp_configuration_guard
  before insert or update on public.whatsapp_config
  for each row execute function public.guard_kiesse_mirror_channel();

-- A Meta message ID is unique within the native channel, including retries
-- with a different contact. The claim is in the same transaction as writes.
create table public.kiesse_mirror_receipts (
  phone_number_id text not null,
  wamid text not null,
  account_id uuid not null references public.accounts(id) on delete cascade,
  primary key (phone_number_id, wamid)
);
alter table public.kiesse_mirror_receipts enable row level security;
revoke all on public.kiesse_mirror_receipts from public, anon, authenticated;
grant select, insert on public.kiesse_mirror_receipts to service_role;

create function public.mirror_kiesse_event(
  p_account_id uuid, p_phone_number_id text, p_wamid text,
  p_contact_phone text, p_direction text, p_body text,
  p_created_at timestamptz, p_ai_generated boolean
) returns jsonb language plpgsql security invoker
set search_path = public, pg_temp as $$
declare
  v_owner uuid;
  v_contact uuid;
  v_conversation uuid;
  v_message uuid;
begin
  if p_account_id is null or p_phone_number_id is null or
     p_wamid is null or length(p_wamid) not between 7 and 512 or
     p_wamid !~ '^wamid\.[A-Za-z0-9_+/=-]+$' or
     p_contact_phone is null or p_contact_phone !~ '^\+[1-9][0-9]{7,14}$' or
     p_direction is null or p_direction not in ('inbound', 'outbound') or
     p_body is null or length(btrim(p_body)) = 0 or length(p_body) > 10000 or
     p_created_at is null or p_created_at < '2020-01-01'::timestamptz or
     p_created_at > now() + interval '5 minutes' or
     p_ai_generated is null or (p_direction = 'inbound' and p_ai_generated) then
    raise exception 'invalid mirror event';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_account_id::text, 712026));
  select a.owner_user_id into v_owner
  from public.kiesse_mirror_accounts m
  join public.accounts a on a.id = m.account_id
  where m.account_id = p_account_id and m.enabled
    and m.phone_number_id = p_phone_number_id
  for share of m;
  if not found or exists (select 1 from public.whatsapp_config where account_id = p_account_id) then
    raise exception 'mirror channel unavailable';
  end if;

  insert into public.kiesse_mirror_receipts (phone_number_id, wamid, account_id)
  values (p_phone_number_id, p_wamid, p_account_id)
  on conflict (phone_number_id, wamid) do nothing;
  if not found then
    return jsonb_build_object('duplicate', true);
  end if;

  insert into public.contacts (account_id, user_id, phone)
  values (p_account_id, v_owner, p_contact_phone)
  on conflict (account_id, phone_normalized) where phone_normalized <> ''
    do nothing returning id into v_contact;
  if v_contact is null then
    select id into strict v_contact from public.contacts
    where account_id = p_account_id
      and phone_normalized = substring(p_contact_phone from 2);
  end if;

  insert into public.conversations (account_id, user_id, contact_id, status, ai_autoreply_disabled)
  values (p_account_id, v_owner, v_contact, 'open', true)
  on conflict (account_id, contact_id) do nothing returning id into v_conversation;
  if v_conversation is null then
    select id into strict v_conversation from public.conversations
    where account_id = p_account_id and contact_id = v_contact;
  end if;

  insert into public.messages (
    conversation_id, sender_type, content_type, content_text, message_id,
    status, created_at, ai_generated
  ) values (
    v_conversation,
    case when p_direction = 'inbound' then 'customer' else 'bot' end,
    'text', p_body, p_wamid,
    case when p_direction = 'inbound' then 'delivered' else 'sent' end,
    p_created_at, p_ai_generated
  ) on conflict (conversation_id, message_id) do nothing returning id into v_message;
  if v_message is null then
    return jsonb_build_object('duplicate', true);
  end if;

  update public.conversations set
    last_message_text = case when last_message_at is null or last_message_at <= p_created_at
      then p_body else last_message_text end,
    status = case when p_direction = 'inbound' and status = 'closed'
       and (last_message_at is null or last_message_at <= p_created_at) then 'open' else status end,
    last_message_at = greatest(last_message_at, p_created_at),
    unread_count = coalesce(unread_count, 0) + case when p_direction = 'inbound' then 1 else 0 end,
    ai_autoreply_disabled = true
  where id = v_conversation and account_id = p_account_id;

  return jsonb_build_object('duplicate', false, 'message_id', v_message, 'conversation_id', v_conversation);
end;
$$;
revoke all on function public.mirror_kiesse_event(uuid,text,text,text,text,text,timestamptz,boolean)
  from public, anon, authenticated;
grant execute on function public.mirror_kiesse_event(uuid,text,text,text,text,text,timestamptz,boolean)
  to service_role;

-- Preserve mirror registrations and receipts when joining another account.
CREATE OR REPLACE FUNCTION public.redeem_invitation(
  p_token_hash TEXT
) RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id UUID := auth.uid();
  v_inv account_invitations%ROWTYPE;
  v_old_account_id UUID;
  v_old_account_owner UUID;
  v_has_other_members BOOLEAN;
  v_has_data BOOLEAN;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_inv
  FROM account_invitations
  WHERE token_hash = p_token_hash
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invitation not found' USING ERRCODE = '22023';
  END IF;
  IF v_inv.accepted_at IS NOT NULL THEN
    RAISE EXCEPTION 'Invitation has already been redeemed'
      USING ERRCODE = '22023';
  END IF;
  IF v_inv.expires_at <= NOW() THEN
    RAISE EXCEPTION 'Invitation has expired' USING ERRCODE = '22023';
  END IF;

  SELECT p.account_id, a.owner_user_id
  INTO v_old_account_id, v_old_account_owner
  FROM profiles p
  JOIN accounts a ON a.id = p.account_id
  WHERE p.user_id = v_caller_id
  FOR UPDATE OF p, a;

  IF v_old_account_id IS NULL THEN
    RAISE EXCEPTION 'Caller has no profile' USING ERRCODE = '42501';
  END IF;

  IF v_old_account_id = v_inv.account_id THEN
    RAISE EXCEPTION 'You are already a member of this account'
      USING ERRCODE = '23505';
  END IF;

  IF v_old_account_owner <> v_caller_id THEN
    RAISE EXCEPTION 'You are already in a shared account; sign up with a different email to join this one'
      USING ERRCODE = '23505';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM profiles
    WHERE account_id = v_old_account_id
      AND user_id <> v_caller_id
  ) INTO v_has_other_members;

  IF v_has_other_members THEN
    RAISE EXCEPTION 'Your account has other members; remove them or transfer ownership before joining another account'
      USING ERRCODE = '23505';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM contacts WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM conversations WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM broadcasts WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM automations WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM automation_logs WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM automation_pending_executions WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM flows WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM flow_runs WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM pipelines WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM deals WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM message_templates WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM tags WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM custom_fields WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM contact_notes WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM whatsapp_config WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM api_keys WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM webhook_endpoints WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM quick_replies WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM notifications WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM ai_configs WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM ai_knowledge_documents WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM ai_knowledge_chunks WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM ai_usage_log WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM kiesse_mirror_accounts WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM kiesse_mirror_receipts WHERE account_id = v_old_account_id
    LIMIT 1
  ) INTO v_has_data;

  IF v_has_data THEN
    RAISE EXCEPTION 'Your account already contains data; sign up with a different email to join this one'
      USING ERRCODE = '23505';
  END IF;

  UPDATE profiles
  SET account_id = v_inv.account_id,
      account_role = v_inv.role
  WHERE user_id = v_caller_id;

  UPDATE account_invitations
  SET accepted_at = NOW(),
      accepted_by_user_id = v_caller_id
  WHERE id = v_inv.id;

  DELETE FROM accounts WHERE id = v_old_account_id;

  RETURN v_inv.account_id;
END;
$$;
commit;
