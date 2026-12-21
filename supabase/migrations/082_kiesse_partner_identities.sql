-- Read-only mirror of Mbanji verified partner identities (A4).
-- Mbanji remains the single source of truth for identity, verification, and credentials.
-- CRM users have strictly read-only SELECT access; writes happen only via HMAC-authenticated Mbanji -> CRM sync.
begin;

create table if not exists public.kiesse_partner_identities (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  contact_id uuid references public.contacts(id) on delete set null,
  mbanji_user_id integer not null check (mbanji_user_id > 0),
  name text not null check (length(trim(name)) > 0 and length(name) <= 160),
  verified_phone_e164 text not null check (verified_phone_e164 ~ '^\+[1-9][0-9]{7,14}$'),
  approval_status text not null check (approval_status in ('active', 'revoked', 'inactive')),
  permissions jsonb not null default '[]'::jsonb check (jsonb_typeof(permissions) = 'array'),
  source text not null default 'mbanji' check (source = 'mbanji'),
  read_only boolean not null default true check (read_only = true),
  verified_at timestamptz,
  synced_at timestamptz not null default now(),
  revoked_at timestamptz,
  revoked_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint kiesse_partner_identities_account_user_uniq unique (account_id, mbanji_user_id),
  constraint kiesse_partner_identities_revoked_coherence check ((approval_status = 'revoked') = (revoked_at is not null))
);

create unique index if not exists kiesse_partner_identities_active_phone_uidx
  on public.kiesse_partner_identities (account_id, verified_phone_e164)
  where approval_status = 'active' and revoked_at is null;

create index if not exists kiesse_partner_identities_contact_idx
  on public.kiesse_partner_identities (account_id, contact_id)
  where contact_id is not null;

alter table public.kiesse_partner_identities enable row level security;

revoke all on public.kiesse_partner_identities from public, anon, authenticated;
grant select on public.kiesse_partner_identities to authenticated;
grant select, insert, update on public.kiesse_partner_identities to service_role;

drop policy if exists kiesse_partner_identities_select_own_account on public.kiesse_partner_identities;
create policy kiesse_partner_identities_select_own_account
  on public.kiesse_partner_identities
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.profiles p
      where p.user_id = auth.uid()
        and p.account_id = kiesse_partner_identities.account_id
    )
  );

commit;
