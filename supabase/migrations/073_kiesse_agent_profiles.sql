begin;
create table if not exists public.kiesse_agent_profiles (
  account_id uuid not null references public.accounts(id) on delete cascade,
  profile_key text not null check (profile_key in ('clientes','parceiros')),
  display_name text not null,
  phone text not null check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  instructions text not null check (length(btrim(instructions)) between 1 and 12000),
  mode text not null default 'test' check (mode = 'test'),
  primary key (account_id, profile_key),
  unique(account_id, phone)
);
alter table public.kiesse_agent_profiles enable row level security;
revoke all on public.kiesse_agent_profiles from public, anon, authenticated;
grant select on public.kiesse_agent_profiles to authenticated;
grant update(instructions) on public.kiesse_agent_profiles to authenticated;
drop policy if exists kiesse_profiles_read on public.kiesse_agent_profiles;
create policy kiesse_profiles_read on public.kiesse_agent_profiles for select to authenticated
using (exists (select 1 from public.profiles p where p.user_id=auth.uid() and p.account_id=kiesse_agent_profiles.account_id));
drop policy if exists kiesse_profiles_edit on public.kiesse_agent_profiles;
create policy kiesse_profiles_edit on public.kiesse_agent_profiles for update to authenticated
using (exists (select 1 from public.profiles p where p.user_id=auth.uid() and p.account_id=kiesse_agent_profiles.account_id and p.account_role in ('owner','admin')))
with check (exists (select 1 from public.profiles p where p.user_id=auth.uid() and p.account_id=kiesse_agent_profiles.account_id and p.account_role in ('owner','admin')));
commit;
