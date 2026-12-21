-- PILOT ONLY. Apply after 085 in isolated preview with producers paused.
-- A pre-existing CRM contact can have a historical official binding.
begin;
lock table public.kiesse_partner_directory, public.kiesse_customer_contact_bindings
  in share row exclusive mode;
-- Abort on any ambiguous historical associations before backfilling, never overwrite.
do $$
begin
  if exists (
    select 1 from (
      select account_id, contact_id, mbanji_user_id
      from public.kiesse_partner_directory where contact_id is not null
      union all
      select account_id, contact_id, mbanji_user_id
      from public.kiesse_customer_contact_bindings
    ) ownerships
    group by account_id,contact_id having count(distinct mbanji_user_id)>1
  ) then raise exception 'existing_cross_directory_contact_conflict'; end if;
end $$;
insert into public.kiesse_customer_contact_bindings(account_id,contact_id,mbanji_user_id)
select distinct account_id,contact_id,mbanji_user_id from public.kiesse_partner_directory
where contact_id is not null on conflict do nothing;
create or replace function public.sync_kiesse_partner_directory(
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

  -- The customer and partner directory share the same official Mbanji identity.
  if p_approval_status = 'active' and p_phone_e164 is not null and exists (
    select 1 from public.kiesse_customer_directory
      where account_id = p_account_id and phone_e164 = p_phone_e164
        and account_status = 'active' and phone_verified and mbanji_user_id <> p_mbanji_user_id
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
    end if;
    if contact is null then raise exception 'contact_link_failed'; end if;
    -- Existing CRM contacts must undergo the same historical ownership check.
    if exists(select 1 from public.kiesse_customer_contact_bindings
      where account_id=p_account_id and contact_id=contact and mbanji_user_id<>p_mbanji_user_id) then
      return jsonb_build_object('result','contact_conflict');
    end if;
    insert into public.kiesse_customer_contact_bindings(account_id,contact_id,mbanji_user_id)
      values(p_account_id,contact,p_mbanji_user_id) on conflict do nothing;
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
commit;
