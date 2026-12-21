-- PILOT ONLY: apply on isolated preview, following migration 083.
-- Official client accounts are created/verified in Mbanji, never by this function.
begin;
create table public.kiesse_customer_directory (
  account_id uuid not null references public.accounts(id) on delete cascade,
  mbanji_user_id integer not null check (mbanji_user_id > 0),
  revision bigint not null check (revision between 1 and 9007199254740991),
  name text not null check (length(trim(name)) between 1 and 160),
  phone_e164 text check (phone_e164 ~ '^\+[1-9][0-9]{7,14}$'),
  email text check (length(email)<=254),
  account_status text not null check(account_status in ('pending','active','revoked')),
  phone_verified boolean not null check(not phone_verified or phone_e164 is not null),
  contact_id uuid references public.contacts(id) on delete set null,
  synced_at timestamptz not null default now(),
  primary key(account_id,mbanji_user_id)
);
create unique index kiesse_customer_verified_phone_idx on public.kiesse_customer_directory(account_id,phone_e164)
  where account_status='active' and phone_verified;
-- Durable binding prevents another source ID inheriting an old CRM conversation.
create table public.kiesse_customer_contact_bindings (
  account_id uuid not null references public.accounts(id) on delete cascade,
  contact_id uuid not null references public.contacts(id) on delete cascade,
  mbanji_user_id integer not null check (mbanji_user_id > 0),
  primary key(account_id,contact_id)
);
alter table public.kiesse_customer_contact_bindings enable row level security;
revoke all on public.kiesse_customer_contact_bindings from public,anon,authenticated;
grant select,insert on public.kiesse_customer_contact_bindings to service_role;
alter table public.kiesse_customer_directory enable row level security;
revoke all on public.kiesse_customer_directory from public,anon,authenticated;
grant select,insert,update on public.kiesse_customer_directory to service_role;
create function public.sync_kiesse_customer_directory(
  p_account_id uuid,p_mbanji_user_id integer,p_revision bigint,p_name text,
  p_phone_e164 text,p_email text,p_account_status text,p_phone_verified boolean
) returns jsonb language plpgsql security invoker set search_path=public,pg_temp as $$
declare
  previous public.kiesse_customer_directory%rowtype;
  existed boolean;
  linked uuid;
  actor uuid;
begin
  if p_account_id is null or p_mbanji_user_id is null or p_mbanji_user_id<=0
    or p_revision is null or p_revision not between 1 and 9007199254740991
    or p_name is null or length(trim(p_name)) not between 1 and 160
    or p_account_status is null or p_account_status not in ('pending','active','revoked')
    or p_phone_verified is null or (p_phone_verified and p_phone_e164 is null)
    or (p_phone_e164 is not null and p_phone_e164 !~ '^\+[1-9][0-9]{7,14}$')
    or (p_email is not null and length(p_email)>254) then
    raise exception 'invalid_event' using errcode='22023';
  end if;
  -- Same advisory lock as 083, so partner and customer claims cannot race.
  perform pg_advisory_xact_lock(hashtextextended('kiesse-directory:' || p_account_id::text,0));
  select * into previous from public.kiesse_customer_directory
    where account_id=p_account_id and mbanji_user_id=p_mbanji_user_id;
  existed:=found;
  if existed and p_revision<previous.revision then
    return jsonb_build_object('result','stale','revision',previous.revision);
  end if;
  if existed and p_revision=previous.revision then
    if (previous.name,previous.phone_e164,previous.email,previous.account_status,previous.phone_verified)
       is distinct from (trim(p_name),p_phone_e164,p_email,p_account_status,p_phone_verified) then
      return jsonb_build_object('result','revision_conflict','revision',previous.revision);
    end if;
    return jsonb_build_object('result','duplicate','revision',previous.revision,'contact_id',previous.contact_id);
  end if;
  if p_account_status='active' and p_phone_verified then
    if exists(select 1 from public.kiesse_customer_directory
      where account_id=p_account_id and phone_e164=p_phone_e164 and phone_verified
      and account_status='active' and mbanji_user_id<>p_mbanji_user_id)
    or exists(select 1 from public.kiesse_partner_directory
      where account_id=p_account_id and phone_e164=p_phone_e164 and approval_status='active'
      and mbanji_user_id<>p_mbanji_user_id) then
      return jsonb_build_object('result','phone_conflict');
    end if;
    select id into linked from public.contacts where account_id=p_account_id
      and phone_normalized=substring(p_phone_e164 from 2);
    if linked is null then
      select user_id into actor from public.profiles where account_id=p_account_id
        and account_role='owner' order by user_id limit 1;
      if actor is null then raise exception 'account_owner_missing'; end if;
      insert into public.contacts(account_id,user_id,phone,name,email)
        values(p_account_id,actor,p_phone_e164,trim(p_name),p_email)
        on conflict do nothing returning id into linked;
      if linked is null then
        select id into linked from public.contacts where account_id=p_account_id
          and phone_normalized=substring(p_phone_e164 from 2);
      end if;
    end if;
    if linked is null then raise exception 'contact_link_failed'; end if;
    -- If another official identity has historical ownership of this contact, refuse reassignment.
    if exists(select 1 from public.kiesse_customer_contact_bindings where account_id=p_account_id
      and contact_id=linked and mbanji_user_id<>p_mbanji_user_id) then
      return jsonb_build_object('result','contact_conflict');
    end if;
    insert into public.kiesse_customer_contact_bindings(account_id,contact_id,mbanji_user_id)
      values(p_account_id,linked,p_mbanji_user_id) on conflict do nothing;
    -- Source-confirmed name replaces provisional name; preserve number, tags and conversations.
    update public.contacts set name=trim(p_name),email=coalesce(p_email,email)
      where id=linked and account_id=p_account_id;
  end if;
  insert into public.kiesse_customer_directory
    (account_id,mbanji_user_id,revision,name,phone_e164,email,account_status,phone_verified,contact_id)
    values(p_account_id,p_mbanji_user_id,p_revision,trim(p_name),p_phone_e164,p_email,p_account_status,p_phone_verified,linked)
    on conflict(account_id,mbanji_user_id) do update set revision=excluded.revision,name=excluded.name,
      phone_e164=excluded.phone_e164,email=excluded.email,account_status=excluded.account_status,
      phone_verified=excluded.phone_verified,contact_id=excluded.contact_id,synced_at=now();
  return jsonb_build_object('result','applied','revision',p_revision,'contact_id',linked);
end;
$$;
revoke all on function public.sync_kiesse_customer_directory(uuid,integer,bigint,text,text,text,text,boolean)
  from public,anon,authenticated;
grant execute on function public.sync_kiesse_customer_directory(uuid,integer,bigint,text,text,text,text,boolean)
  to service_role;
commit;
