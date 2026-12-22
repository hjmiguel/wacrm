-- Configurable per-channel inbound pilot / verified-partner gate (Configuração Primeiro).
-- Inert by default (enabled = false). When enabled for a phone_number_id (e.g. Partners 050),
-- automated flows, automations, and AI auto-reply only run for senders allowed by pilot_allowlist
-- and/or active non-revoked rows in kiesse_partner_identities.
begin;

create table if not exists public.kiesse_inbound_pilot_gates (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  phone_number_id text not null check (phone_number_id ~ '^[0-9]{6,32}$'),
  channel_label text not null default '' check (length(channel_label) <= 80),
  enabled boolean not null default false,
  require_verified_partner boolean not null default true,
  pilot_allowlist text[] not null default '{}'::text[],
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint kiesse_inbound_pilot_gates_account_phone_uniq unique (account_id, phone_number_id)
);

create table if not exists public.kiesse_inbound_pilot_gate_audit (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  phone_number_id text not null,
  actor_user_id uuid references auth.users(id) on delete set null,
  previous_state jsonb,
  new_state jsonb not null,
  created_at timestamptz not null default now()
);

create index if not exists kiesse_inbound_pilot_gate_audit_account_idx
  on public.kiesse_inbound_pilot_gate_audit (account_id, created_at desc);

alter table public.kiesse_inbound_pilot_gates enable row level security;
alter table public.kiesse_inbound_pilot_gate_audit enable row level security;

revoke all on public.kiesse_inbound_pilot_gates from public, anon, authenticated;
revoke all on public.kiesse_inbound_pilot_gate_audit from public, anon, authenticated;

grant select on public.kiesse_inbound_pilot_gates to authenticated;
grant select on public.kiesse_inbound_pilot_gate_audit to authenticated;
grant select, insert, update on public.kiesse_inbound_pilot_gates to service_role;
grant select, insert on public.kiesse_inbound_pilot_gate_audit to service_role;

drop policy if exists kiesse_inbound_pilot_gates_select_own_account on public.kiesse_inbound_pilot_gates;
create policy kiesse_inbound_pilot_gates_select_own_account
  on public.kiesse_inbound_pilot_gates
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.profiles p
      where p.user_id = auth.uid()
        and p.account_id = kiesse_inbound_pilot_gates.account_id
    )
  );

drop policy if exists kiesse_inbound_pilot_gate_audit_select_own_account on public.kiesse_inbound_pilot_gate_audit;
create policy kiesse_inbound_pilot_gate_audit_select_own_account
  on public.kiesse_inbound_pilot_gate_audit
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.profiles p
      where p.user_id = auth.uid()
        and p.account_id = kiesse_inbound_pilot_gate_audit.account_id
    )
  );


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
    union all select 1 from kiesse_channel_handoffs where account_id = v_old_account_id
    union all select 1 from kiesse_partner_identities where account_id = v_old_account_id
    union all select 1 from kiesse_inbound_pilot_gates where account_id = v_old_account_id
    union all select 1 from kiesse_inbound_pilot_gate_audit where account_id = v_old_account_id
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
