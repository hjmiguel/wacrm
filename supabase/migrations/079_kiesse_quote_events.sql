-- P1.V.3: Idempotent quote_event v1 mirror ingestion for Kiesse quote viewer
-- and booking-request telemetry. Strictly append-only activity log: never
-- creates or modifies pipeline deals, automations, or outbound WhatsApp sends.
begin;

create table if not exists public.kiesse_quote_events (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  phone_number_id text not null,
  schema_version integer not null check (schema_version = 1),
  action text not null check (action in ('quote_viewed', 'quote_expired', 'booking_requested')),
  quote_id text not null check (char_length(quote_id) between 4 and 128),
  booking_id bigint null check (booking_id is null or booking_id > 0),
  category text not null check (category in ('space', 'hotel', 'tour', 'event', 'boat', 'car')),
  object_id bigint not null check (object_id > 0),
  channel text not null check (char_length(channel) between 2 and 64),
  contact_phone_hash text not null check (char_length(contact_phone_hash) between 16 and 128),
  occurred_at timestamptz not null,
  received_at timestamptz not null default now(),
  constraint kiesse_quote_events_idempotency unique (account_id, quote_id, action)
);

create index if not exists kiesse_quote_events_account_occurred_idx
  on public.kiesse_quote_events (account_id, occurred_at desc);

create index if not exists kiesse_quote_events_contact_idx
  on public.kiesse_quote_events (account_id, contact_phone_hash, occurred_at desc);

alter table public.kiesse_quote_events enable row level security;

revoke all on public.kiesse_quote_events from public, anon, authenticated;
grant select, insert on public.kiesse_quote_events to service_role;

create or replace function public.mirror_kiesse_quote_event(
  p_account_id uuid,
  p_phone_number_id text,
  p_schema_version integer,
  p_action text,
  p_quote_id text,
  p_booking_id bigint,
  p_category text,
  p_object_id bigint,
  p_channel text,
  p_contact_phone_hash text,
  p_occurred_at timestamptz
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_event_id uuid;
  v_deduplicated boolean := false;
begin
  if not exists (
    select 1
    from public.kiesse_mirror_accounts
    where account_id = p_account_id
      and phone_number_id = p_phone_number_id
      and enabled = true
  ) then
    raise exception 'mirror account not registered' using errcode = '42501';
  end if;

  insert into public.kiesse_quote_events (
    account_id,
    phone_number_id,
    schema_version,
    action,
    quote_id,
    booking_id,
    category,
    object_id,
    channel,
    contact_phone_hash,
    occurred_at
  ) values (
    p_account_id,
    p_phone_number_id,
    p_schema_version,
    p_action,
    p_quote_id,
    p_booking_id,
    p_category,
    p_object_id,
    p_channel,
    p_contact_phone_hash,
    p_occurred_at
  )
  on conflict (account_id, quote_id, action) do nothing
  returning id into v_event_id;

  if v_event_id is null then
    v_deduplicated := true;
    select id into v_event_id
    from public.kiesse_quote_events
    where account_id = p_account_id
      and quote_id = p_quote_id
      and action = p_action;
  end if;

  return jsonb_build_object(
    'ok', true,
    'event_type', 'quote_event',
    'schema_version', p_schema_version,
    'event_id', v_event_id,
    'deduplicated', v_deduplicated,
    'action', p_action,
    'quote_id', p_quote_id,
    'booking_id', p_booking_id
  );
end;
$$;

revoke all on function public.mirror_kiesse_quote_event(
  uuid, text, integer, text, text, bigint, text, bigint, text, text, timestamptz
) from public, anon, authenticated;

grant execute on function public.mirror_kiesse_quote_event(
  uuid, text, integer, text, text, bigint, text, bigint, text, text, timestamptz
) to service_role;

-- Preserve quote event history when redeeming an account invitation.
create or replace function public.redeem_invitation(
  p_token_hash text
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller_id uuid := auth.uid();
  v_inv account_invitations%rowtype;
  v_old_account_id uuid;
  v_old_account_owner uuid;
  v_has_other_members boolean;
  v_has_data boolean;
begin
  if v_caller_id is null then
    raise exception 'Unauthorized' using errcode = '42501';
  end if;

  select * into v_inv
  from account_invitations
  where token_hash = p_token_hash
  for update;

  if not found then
    raise exception 'Invitation not found' using errcode = '22023';
  end if;
  if v_inv.accepted_at is not null then
    raise exception 'Invitation has already been redeemed'
      using errcode = '22023';
  end if;
  if v_inv.expires_at <= now() then
    raise exception 'Invitation has expired' using errcode = '22023';
  end if;

  select p.account_id, a.owner_user_id
  into v_old_account_id, v_old_account_owner
  from profiles p
  join accounts a on a.id = p.account_id
  where p.user_id = v_caller_id
  for update of p, a;

  if v_old_account_id is null then
    raise exception 'Caller has no profile' using errcode = '42501';
  end if;

  if v_old_account_id = v_inv.account_id then
    raise exception 'You are already a member of this account'
      using errcode = '23505';
  end if;

  if v_old_account_owner <> v_caller_id then
    raise exception 'You are already in a shared account; sign up with a different email to join this one'
      using errcode = '23505';
  end if;

  select exists (
    select 1 from profiles
    where account_id = v_old_account_id
      and user_id <> v_caller_id
  ) into v_has_other_members;

  if v_has_other_members then
    raise exception 'Your account has other members; remove them or transfer ownership before joining another account'
      using errcode = '23505';
  end if;

  select exists (
    select 1 from contacts where account_id = v_old_account_id
    union all select 1 from conversations where account_id = v_old_account_id
    union all select 1 from broadcasts where account_id = v_old_account_id
    union all select 1 from automations where account_id = v_old_account_id
    union all select 1 from automation_logs where account_id = v_old_account_id
    union all select 1 from automation_pending_executions where account_id = v_old_account_id
    union all select 1 from flows where account_id = v_old_account_id
    union all select 1 from flow_runs where account_id = v_old_account_id
    union all select 1 from pipelines where account_id = v_old_account_id
    union all select 1 from deals where account_id = v_old_account_id
    union all select 1 from message_templates where account_id = v_old_account_id
    union all select 1 from tags where account_id = v_old_account_id
    union all select 1 from custom_fields where account_id = v_old_account_id
    union all select 1 from contact_notes where account_id = v_old_account_id
    union all select 1 from whatsapp_config where account_id = v_old_account_id
    union all select 1 from api_keys where account_id = v_old_account_id
    union all select 1 from webhook_endpoints where account_id = v_old_account_id
    union all select 1 from quick_replies where account_id = v_old_account_id
    union all select 1 from notifications where account_id = v_old_account_id
    union all select 1 from ai_configs where account_id = v_old_account_id
    union all select 1 from ai_knowledge_documents where account_id = v_old_account_id
    union all select 1 from ai_knowledge_chunks where account_id = v_old_account_id
    union all select 1 from ai_usage_log where account_id = v_old_account_id
    union all select 1 from kiesse_mirror_accounts where account_id = v_old_account_id
    union all select 1 from kiesse_mirror_receipts where account_id = v_old_account_id
    union all select 1 from kiesse_agent_profiles where account_id = v_old_account_id
    union all select 1 from kiesse_booking_projection where account_id = v_old_account_id
    union all select 1 from kiesse_quote_events where account_id = v_old_account_id
    limit 1
  ) into v_has_data;

  if v_has_data then
    raise exception 'Your account already contains data; sign up with a different email to join this one'
      using errcode = '23505';
  end if;

  update profiles
  set account_id = v_inv.account_id,
      account_role = v_inv.role
  where user_id = v_caller_id;

  update account_invitations
  set accepted_at = now(),
      accepted_by_user_id = v_caller_id
  where id = v_inv.id;

  delete from accounts where id = v_old_account_id;

  return v_inv.account_id;
end;
$$;

commit;
