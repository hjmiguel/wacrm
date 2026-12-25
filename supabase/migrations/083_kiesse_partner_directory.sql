-- Commercial partner registry. Does not change verified identities or access permissions.
begin;

create table public.kiesse_partner_directory (
  account_id uuid not null references public.accounts(id) on delete cascade,
  mbanji_user_id integer not null check (mbanji_user_id > 0),
  revision bigint not null check (revision between 1 and 9007199254740991),
  name text not null check (length(trim(name)) between 1 and 160),
  phone_e164 text check (phone_e164 ~ '^\+[1-9][0-9]{7,14}$'),
  email text check (length(email) <= 254),
  approval_status text not null check (approval_status in ('active','inactive','revoked')),
  contact_id uuid references public.contacts(id) on delete set null,
  synced_at timestamptz not null default now(),
  primary key (account_id, mbanji_user_id)
);
create unique index kiesse_partner_directory_active_phone_uidx
  on public.kiesse_partner_directory(account_id, phone_e164)
  where approval_status = 'active' and phone_e164 is not null;

alter table public.kiesse_partner_directory enable row level security;
revoke all on public.kiesse_partner_directory from public, anon, authenticated;
grant select, insert, update on public.kiesse_partner_directory to service_role;

-- One transaction per event; order by source revision, never arrival time.
create function public.sync_kiesse_partner_directory(
  p_account_id uuid, p_mbanji_user_id integer, p_revision bigint, p_name text,
  p_phone_e164 text, p_email text, p_approval_status text
) returns jsonb language plpgsql security invoker set search_path = public, pg_temp as $$
declare
  old_row public.kiesse_partner_directory%rowtype;
  contact uuid;
  actor uuid;
  was_existing boolean;
begin
  if p_account_id is null or p_mbanji_user_id is null or p_mbanji_user_id <= 0
    or p_revision is null or p_revision not between 1 and 9007199254740991
    or p_name is null or length(trim(p_name)) not between 1 and 160
    or p_approval_status is null or p_approval_status not in ('active','inactive','revoked')
    or (p_phone_e164 is not null and p_phone_e164 !~ '^\+[1-9][0-9]{7,14}$')
    or (p_email is not null and length(p_email) > 254) then
    raise exception 'invalid_event' using errcode = '22023';
  end if;

  -- Serialize commercial directory writes per tenant, including cross-partner phone changes.
  perform pg_advisory_xact_lock(hashtextextended('kiesse-directory:' || p_account_id::text, 0));
  select * into old_row from public.kiesse_partner_directory
    where account_id = p_account_id and mbanji_user_id = p_mbanji_user_id;
  was_existing := found;
  if was_existing and p_revision < old_row.revision then
    return jsonb_build_object('result','stale','revision',old_row.revision);
  end if;
  if was_existing and p_revision = old_row.revision and
    (old_row.name,old_row.phone_e164,old_row.email,old_row.approval_status)
    is distinct from (trim(p_name),p_phone_e164,p_email,p_approval_status) then
    return jsonb_build_object('result','revision_conflict','revision',old_row.revision);
  end if;
  if p_approval_status = 'active' and p_phone_e164 is not null and exists (
    select 1 from public.kiesse_partner_directory
      where account_id = p_account_id and phone_e164 = p_phone_e164
        and approval_status = 'active' and mbanji_user_id <> p_mbanji_user_id
  ) then
    return jsonb_build_object('result','phone_conflict');
  end if;

  -- Contact classification is independent of WhatsApp identity/permissions.
  -- Never repoint historical conversations by rewriting an existing phone.
  if p_approval_status = 'active' and p_phone_e164 is not null then
    select id into contact from public.contacts where account_id = p_account_id
      and phone_normalized = substring(p_phone_e164 from 2);
    if contact is null then
      select user_id into actor from public.profiles
        where account_id = p_account_id and account_role = 'owner'
        order by user_id limit 1;
      if actor is null then raise exception 'account_owner_missing'; end if;
      insert into public.contacts (account_id,user_id,phone,name,email)
        values (p_account_id,actor,p_phone_e164,trim(p_name),p_email)
        on conflict do nothing returning id into contact;
      if contact is null then
        select id into contact from public.contacts where account_id = p_account_id
          and phone_normalized = substring(p_phone_e164 from 2);
      end if;
      if contact is null then raise exception 'contact_link_failed'; end if;
    end if;
  end if;

  -- Existing contacts retain manual fields and channel tags; source data stays here.
  -- Suspended/old phones remain in historical contacts but are not linked as active partners.
  insert into public.kiesse_partner_directory
    (account_id,mbanji_user_id,revision,name,phone_e164,email,approval_status,contact_id,synced_at)
    values (p_account_id,p_mbanji_user_id,p_revision,trim(p_name),p_phone_e164,p_email,
      p_approval_status,contact,now())
    on conflict (account_id,mbanji_user_id) do update set
      revision=excluded.revision,name=excluded.name,phone_e164=excluded.phone_e164,
      email=excluded.email,approval_status=excluded.approval_status,
      contact_id=excluded.contact_id,synced_at=excluded.synced_at;
  return jsonb_build_object('result', case when was_existing and p_revision=old_row.revision
    then 'duplicate' else 'applied' end,'revision',p_revision,'contact_id',contact);
end;
$$;
revoke all on function public.sync_kiesse_partner_directory(uuid,integer,bigint,text,text,text,text)
  from public, anon, authenticated;
grant execute on function public.sync_kiesse_partner_directory(uuid,integer,bigint,text,text,text,text)
  to service_role;
commit;
