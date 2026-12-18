-- Multi-channel Kiesse native mirror (e.g. Clientes 501 + Parceiros 050)
-- on a dedicated supervision account, with channel labels, contact tags, and
-- delivery status updates. Direct Meta WhatsApp configuration remains forbidden.
begin;

alter table public.kiesse_mirror_accounts
  drop constraint if exists kiesse_mirror_accounts_pkey;

alter table public.kiesse_mirror_accounts
  add constraint kiesse_mirror_accounts_pkey primary key (account_id, phone_number_id);

alter table public.kiesse_mirror_accounts
  add column if not exists channel_label text not null default '',
  add column if not exists tag_color text not null default '#3b82f6';

create index if not exists idx_kiesse_mirror_accounts_account_id
  on public.kiesse_mirror_accounts (account_id);

create or replace function public.mirror_kiesse_event(
  p_account_id uuid, p_phone_number_id text, p_wamid text,
  p_contact_phone text, p_direction text, p_body text,
  p_created_at timestamptz, p_ai_generated boolean
) returns jsonb language plpgsql security invoker
set search_path = public, pg_temp as $$
declare
  v_owner uuid;
  v_channel_label text;
  v_tag_color text;
  v_display_body text;
  v_contact uuid;
  v_conversation uuid;
  v_message uuid;
  v_tag uuid;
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

  select a.owner_user_id, coalesce(btrim(m.channel_label), ''), coalesce(nullif(btrim(m.tag_color), ''), '#3b82f6')
    into v_owner, v_channel_label, v_tag_color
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

  if v_channel_label <> '' then
    select id into v_tag
    from public.tags
    where account_id = p_account_id and name = v_channel_label
    limit 1;
    if v_tag is null then
      insert into public.tags (account_id, user_id, name, color)
      values (p_account_id, v_owner, v_channel_label, v_tag_color)
      returning id into v_tag;
    end if;
    insert into public.contact_tags (contact_id, tag_id)
    values (v_contact, v_tag)
    on conflict (contact_id, tag_id) do nothing;
  end if;

  v_display_body := case
    when v_channel_label = '' then p_body
    when left(p_body, length('[' || v_channel_label || '] ')) = '[' || v_channel_label || '] ' then p_body
    else '[' || v_channel_label || '] ' || p_body
  end;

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
    'text', v_display_body, p_wamid,
    case when p_direction = 'inbound' then 'delivered' else 'sent' end,
    p_created_at, p_ai_generated
  ) on conflict (conversation_id, message_id) do nothing returning id into v_message;
  if v_message is null then
    return jsonb_build_object('duplicate', true);
  end if;

  update public.conversations set
    last_message_text = case when last_message_at is null or last_message_at <= p_created_at
      then v_display_body else last_message_text end,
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

create or replace function public.mirror_kiesse_status(
  p_account_id uuid, p_phone_number_id text, p_wamid text, p_status text
) returns jsonb language plpgsql security invoker
set search_path = public, pg_temp as $$
declare
  v_updated integer;
begin
  if p_account_id is null or p_phone_number_id is null or
     p_wamid is null or length(p_wamid) not between 7 and 512 or
     p_wamid !~ '^wamid\.[A-Za-z0-9_+/=-]+$' or
     p_status is null or p_status not in ('sent', 'delivered', 'read', 'failed') then
    raise exception 'invalid mirror status';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_account_id::text, 712026));

  if not exists (
    select 1 from public.kiesse_mirror_accounts m
    where m.account_id = p_account_id
      and m.phone_number_id = p_phone_number_id
      and m.enabled
  ) or exists (select 1 from public.whatsapp_config where account_id = p_account_id) then
    raise exception 'mirror channel unavailable';
  end if;

  if not exists (
    select 1 from public.kiesse_mirror_receipts
    where phone_number_id = p_phone_number_id
      and wamid = p_wamid
      and account_id = p_account_id
  ) then
    return jsonb_build_object('updated', false);
  end if;

  update public.messages m
  set status = p_status
  from public.conversations c
  where m.conversation_id = c.id
    and c.account_id = p_account_id
    and m.message_id = p_wamid
    and (
      (p_status = 'sent' and m.status = 'sending')
      or (p_status = 'delivered' and m.status in ('sending', 'sent'))
      or (p_status = 'read' and m.status in ('sending', 'sent', 'delivered'))
      or (p_status = 'failed' and m.status in ('sending', 'sent'))
    );

  get diagnostics v_updated = row_count;
  return jsonb_build_object('updated', v_updated > 0);
end;
$$;

revoke all on function public.mirror_kiesse_status(uuid,text,text,text)
  from public, anon, authenticated;
grant execute on function public.mirror_kiesse_status(uuid,text,text,text)
  to service_role;

commit;
