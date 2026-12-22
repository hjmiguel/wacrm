-- Per-channel mutual exclusion between direct Meta (whatsapp_config) and
-- native mirror (kiesse_mirror_accounts). A single workspace may keep one
-- channel mirrored (e.g. Clientes 501) while another channel is connected
-- directly (e.g. Parceiros 050), but the same phone_number_id can never
-- exist in both modes simultaneously.
--
-- Also scopes mirror_kiesse_event, mirror_kiesse_status, sync_kiesse_booking
-- and tick_kiesse_shadow_reminders per channel so hybrid workspaces keep
-- mirroring unaffected channels without breaking existing pure-mirror rules.
-- In hybrid accounts, mirror_kiesse_event preserves existing ai_autoreply_disabled
-- on updates so mirrored traffic on one channel does not pause direct AI on another.
begin;

create or replace function public.guard_kiesse_mirror_channel()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.account_id::text, 712026));
  if tg_table_name = 'kiesse_mirror_accounts' then
    if exists (
      select 1 from public.whatsapp_config
      where phone_number_id = new.phone_number_id
    ) then
      raise exception 'mirror channel must not have a WhatsApp configuration';
    end if;
  elsif exists (
    select 1 from public.kiesse_mirror_accounts
    where phone_number_id = new.phone_number_id
  ) then
    raise exception 'direct WhatsApp configuration forbidden for mirror channel';
  end if;
  return new;
end;
$function$;
revoke all on function public.guard_kiesse_mirror_channel() from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.mirror_kiesse_event(p_account_id uuid, p_phone_number_id text, p_wamid text, p_contact_phone text, p_direction text, p_body text, p_created_at timestamp with time zone, p_ai_generated boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_owner uuid;
  v_channel_label text;
  v_tag_color text;
  v_display_body text;
  v_contact uuid;
  v_conversation uuid;
  v_message uuid;
  v_tag uuid;
  v_is_hybrid boolean;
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

  if not found or exists (select 1 from public.whatsapp_config where phone_number_id = p_phone_number_id) then
    raise exception 'mirror channel unavailable';
  end if;

  v_is_hybrid := exists (select 1 from public.whatsapp_config where account_id = p_account_id);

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
  values (p_account_id, v_owner, v_contact, 'open', not v_is_hybrid)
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
    ai_autoreply_disabled = case when v_is_hybrid then ai_autoreply_disabled else true end
  where id = v_conversation and account_id = p_account_id;

  return jsonb_build_object('duplicate', false, 'message_id', v_message, 'conversation_id', v_conversation);
end;
$function$
;
revoke all on function public.mirror_kiesse_event(uuid, text, text, text, text, text, timestamptz, boolean) from public, anon, authenticated;
grant execute on function public.mirror_kiesse_event(uuid, text, text, text, text, text, timestamptz, boolean) to service_role;

CREATE OR REPLACE FUNCTION public.mirror_kiesse_status(p_account_id uuid, p_phone_number_id text, p_wamid text, p_status text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
  ) or exists (select 1 from public.whatsapp_config where phone_number_id = p_phone_number_id) then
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
$function$
;
revoke all on function public.mirror_kiesse_status(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.mirror_kiesse_status(uuid, text, text, text) to service_role;

CREATE OR REPLACE FUNCTION public.sync_kiesse_booking(p_account_id uuid, p_booking_id bigint, p_role text, p_test_mode boolean, p_revision bigint, p_fingerprint text, p_phone text, p_approval text, p_payment text, p_amount_minor bigint, p_has_reference boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_owner uuid; v_pipeline uuid; v_stage uuid; v_contact uuid;
  v_deal uuid; v_old public.kiesse_booking_projection%rowtype;
  v_title text; v_stage_name text; v_pipeline_name text; v_count integer;
  v_status text := 'open';
begin
  if p_account_id is null or p_booking_id is null or p_booking_id <= 0
    or p_role is null or p_role not in ('clientes','parceiros')
    or p_test_mode is null or p_revision is null or p_revision <= 0
    or p_fingerprint is null or p_fingerprint !~ '^[a-f0-9]{64}$'
    or p_phone is null or p_phone !~ '^\+[1-9][0-9]{7,14}$'
    or p_approval is null or p_approval not in ('pending','approved','rejected','expired')
    or p_payment is null or p_payment not in ('unpaid','paid')
    or p_amount_minor is null or p_amount_minor not between 0 and 99999999999
    or p_has_reference is null
    or ((p_has_reference or p_payment = 'paid') and (p_approval <> 'approved' or p_amount_minor <= 0)) then
    raise exception 'invalid booking snapshot';
  end if;
  -- Serializes with native mirror; all contact/deal/projection changes are atomic.
  perform pg_advisory_xact_lock(hashtextextended(p_account_id::text, 712026));
  select a.owner_user_id into v_owner from public.accounts a
    where a.id = p_account_id and exists (
      select 1 from public.kiesse_mirror_accounts m
      where m.account_id = a.id and m.enabled
      and lower(m.channel_label) like p_role || ' %'
      and not exists (
        select 1 from public.whatsapp_config w
        where w.phone_number_id = m.phone_number_id
      )
    );
  if not found then
    raise exception 'mirror scope unavailable';
  end if;

  select * into v_old from public.kiesse_booking_projection
    where account_id=p_account_id and booking_id=p_booking_id and role=p_role and test_mode=p_test_mode;
  if found then
    if p_revision < v_old.revision then return jsonb_build_object('state','stale'); end if;
    if p_revision = v_old.revision then
      if p_fingerprint <> v_old.fingerprint then return jsonb_build_object('state','conflict'); end if;
      return jsonb_build_object('state','duplicate');
    end if;
    v_deal := v_old.deal_id;
  end if;
  if p_role = 'clientes' then
    v_pipeline_name := 'Kiesse Clientes — Reservas';
    v_stage_name := case
      when p_approval in ('rejected','expired') then 'Recusada ou expirada'
      when p_payment='paid' then 'Paga — reserva confirmada'
      when p_approval='approved' then 'Aprovada — aguarda pagamento'
      else 'Aguarda confirmação do parceiro' end;
    if p_payment='paid' then v_status := 'won';
    elsif p_approval in ('rejected','expired') then v_status := 'lost'; end if;
  else
    v_pipeline_name := 'Kiesse Parceiros — Operações';
    v_stage_name := case when p_approval='approved' then 'Disponibilidade aprovada'
      when p_approval in ('rejected','expired') then 'Disponibilidade recusada'
      else 'Aguarda decisão' end;
  end if;
  select id into strict v_pipeline from public.pipelines where account_id=p_account_id and name=v_pipeline_name;
  select id into strict v_stage from public.pipeline_stages where pipeline_id=v_pipeline and name=v_stage_name;
  insert into public.contacts (account_id,user_id,phone) values (p_account_id,v_owner,p_phone)
    on conflict (account_id,phone_normalized) where phone_normalized <> '' do nothing;
  select id into strict v_contact from public.contacts where account_id=p_account_id and phone_normalized=substring(p_phone from 2);
  v_title := (case when p_test_mode then '[TESTE INTERNO] ' else '' end) || 'Reserva #' || p_booking_id::text;

  if v_deal is null then
    -- Adopt a pre-existing canonical CRM card only if the match is unambiguous.
    select count(*) into v_count from public.deals where account_id=p_account_id and pipeline_id=v_pipeline and title=v_title;
    if v_count > 1 then return jsonb_build_object('state','conflict'); end if;
    if v_count=1 then
      select id into v_deal from public.deals where account_id=p_account_id and pipeline_id=v_pipeline and title=v_title and contact_id=v_contact;
      if v_deal is null or exists (select 1 from public.kiesse_booking_projection where deal_id=v_deal) then
        return jsonb_build_object('state','conflict');
      end if;
    end if;
  end if;
  if v_deal is null then
    insert into public.deals (account_id,user_id,pipeline_id,stage_id,contact_id,title,value,currency,status,notes)
    values (p_account_id,v_owner,v_pipeline,v_stage,v_contact,v_title,
      case when p_role='clientes' and not p_test_mode then p_amount_minor::numeric/100 else 0 end,
      'AOA',case when p_test_mode then 'open' else v_status end,
      'Sincronização Mbanji; aprovação e pagamentos são geridos exclusivamente na Mbanji.')
    returning id into v_deal;
  else
    update public.deals set stage_id=v_stage,
      value=case when p_role='clientes' and not p_test_mode then p_amount_minor::numeric/100 else 0 end,
      currency='AOA',status=case when p_test_mode then 'open' else v_status end
      where id=v_deal and account_id=p_account_id and pipeline_id=v_pipeline and contact_id=v_contact;
    if not found then return jsonb_build_object('state','conflict'); end if;
  end if;
  insert into public.kiesse_booking_projection
    (account_id,booking_id,role,test_mode,revision,fingerprint,deal_id,shadow_approval,shadow_payment,shadow_has_reference,shadow_amount_minor)
    values (p_account_id,p_booking_id,p_role,p_test_mode,p_revision,p_fingerprint,v_deal,p_approval,p_payment,p_has_reference,p_amount_minor)
    on conflict(account_id,booking_id,role,test_mode) do update
    set revision=excluded.revision,fingerprint=excluded.fingerprint,updated_at=now(),
      shadow_approval=excluded.shadow_approval,shadow_payment=excluded.shadow_payment,
      shadow_has_reference=excluded.shadow_has_reference,shadow_amount_minor=excluded.shadow_amount_minor;
  return jsonb_build_object('state','synced');
end;
$function$
;
revoke all on function public.sync_kiesse_booking(uuid, bigint, text, boolean, bigint, text, text, text, text, bigint, boolean) from public, anon, authenticated;
grant execute on function public.sync_kiesse_booking(uuid, bigint, text, boolean, bigint, text, text, text, text, bigint, boolean) to service_role;

CREATE OR REPLACE FUNCTION public.tick_kiesse_shadow_reminders()
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_account uuid; v_count integer; v_total integer:=0;
begin
  for v_account in
    select account_id from public.kiesse_booking_reminders
    where status='scheduled' and due_at<=now()
    group by account_id order by min(due_at) limit 20
  loop
    if not pg_try_advisory_xact_lock(hashtextextended(v_account::text,712026)) then continue; end if;
    with batch as (
      select r.account_id,r.booking_id,r.role,r.test_mode,r.kind,
      case when not exists(select 1 from public.kiesse_mirror_accounts m
          where m.account_id=r.account_id and m.enabled and lower(m.channel_label) like r.role||' %'
            and not exists(select 1 from public.whatsapp_config w where w.phone_number_id=m.phone_number_id))
        or not coalesce(p.shadow_payment='unpaid' and
          ((r.kind='approval' and p.shadow_approval='pending') or
           (r.kind='payment' and p.shadow_approval='approved' and p.shadow_has_reference and p.shadow_amount_minor>0)),false)
        then 'cancelled'
        when r.expires_at<=now() then 'expired' else 'shadow_due' end as result
      from public.kiesse_booking_reminders r
      join public.kiesse_booking_projection p using(account_id,booking_id,role,test_mode)
      where r.account_id=v_account and r.status='scheduled' and r.due_at<=now()
      order by r.due_at,r.booking_id,r.kind limit 100 for update of r skip locked
    )
    update public.kiesse_booking_reminders r set status=b.result,evaluated_at=now()
      from batch b where (r.account_id,r.booking_id,r.role,r.test_mode,r.kind)=(b.account_id,b.booking_id,b.role,b.test_mode,b.kind);
    get diagnostics v_count=row_count; v_total:=v_total+v_count;
  end loop;
  return v_total;
end; $function$
;
revoke all on function public.tick_kiesse_shadow_reminders() from public, anon, authenticated;
grant execute on function public.tick_kiesse_shadow_reminders() to service_role;

commit;
