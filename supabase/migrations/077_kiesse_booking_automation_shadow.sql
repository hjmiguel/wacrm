-- P1: atomically capture trusted booking transitions for native automation review.
-- Deliberately shadow-only; no writes to contact tags, automation runs, queues,
-- Meta, or the payment gateway. Existing channels retain the sole sender.
begin;
alter table public.kiesse_booking_projection
  add column if not exists shadow_approval text,
  add column if not exists shadow_payment text,
  add column if not exists shadow_has_reference boolean,
  add column if not exists shadow_amount_minor bigint;
alter table public.kiesse_booking_projection
  add constraint kiesse_booking_shadow_state_check check (
    (shadow_approval is null and shadow_payment is null and shadow_has_reference is null and shadow_amount_minor is null)
    or (shadow_approval is not null and shadow_approval in ('pending','approved','rejected','expired')
      and shadow_payment is not null and shadow_payment in ('unpaid','paid')
      and shadow_has_reference is not null and shadow_amount_minor is not null
      and shadow_amount_minor between 0 and 99999999999
      and (not (shadow_has_reference or shadow_payment='paid') or
        (shadow_approval='approved' and shadow_amount_minor>0)))
  );

create table public.kiesse_booking_automation_events (
  account_id uuid not null,
  booking_id bigint not null,
  role text not null,
  test_mode boolean not null check (test_mode),
  event_type text not null check (event_type in (
    'booking.pending','booking.approved','booking.rejected','booking.expired',
    'payment.reference_created','payment.paid')),
  revision bigint not null check (revision>0),
  amount_minor bigint not null check (amount_minor between 0 and 99999999999),
  candidate_automation_ids uuid[] not null default '{}',
  dispatch_status text not null default 'shadow' check (dispatch_status='shadow'),
  created_at timestamptz not null default now(),
  primary key (account_id,booking_id,role,test_mode,event_type),
  foreign key (account_id,booking_id,role,test_mode)
    references public.kiesse_booking_projection(account_id,booking_id,role,test_mode)
    on delete restrict
);
alter table public.kiesse_booking_automation_events enable row level security;
revoke all on public.kiesse_booking_automation_events from public,anon,authenticated;
-- Immutable shadow receipts; even service_role has no UPDATE/DELETE grant.
grant select,insert on public.kiesse_booking_automation_events to service_role;

create or replace function public.capture_kiesse_booking_shadow_events()
returns trigger language plpgsql security invoker set search_path=public,pg_temp as $$
declare
  v_events text[] := '{}';
  v_event text;
  v_tag text;
  v_names text[];
  v_candidates uuid[];
begin
  -- Explicit pilot-only boundary. Older accepted cards are baselined on their
  -- next update: no reconstruction or dispatch of historical notifications.
  if not new.test_mode or new.shadow_approval is null then return new; end if;
  -- A terminal event cannot be followed by a second notification cycle,
  -- even when a newer upstream revision accidentally regresses the stage.
  if exists(select 1 from public.kiesse_booking_automation_events e
    where e.account_id=new.account_id and e.booking_id=new.booking_id
      and e.role=new.role and e.test_mode=new.test_mode
      and e.event_type in ('booking.rejected','booking.expired','payment.paid')) then
    return new;
  end if;
  if tg_op='INSERT' then
    if new.shadow_approval='pending' then v_events:=array['booking.pending']; end if;
  elsif old.shadow_approval is not null and new.revision>old.revision then
    if old.shadow_approval='pending' then
      case new.shadow_approval
        when 'approved' then v_events:=array_append(v_events,'booking.approved');
        when 'rejected' then v_events:=array_append(v_events,'booking.rejected');
        when 'expired' then v_events:=array_append(v_events,'booking.expired');
        else null;
      end case;
    end if;
    -- Never infer financial transitions from an already rejected/expired
    -- booking or from the initial observation of an historical paid booking.
    if old.shadow_approval in ('pending','approved') and new.shadow_approval='approved'
      and old.shadow_payment='unpaid' then
      if new.shadow_has_reference and not old.shadow_has_reference then
        v_events:=array_append(v_events,'payment.reference_created');
      end if;
      if new.shadow_payment='paid' then v_events:=array_append(v_events,'payment.paid'); end if;
    end if;
  end if;
  foreach v_event in array v_events loop
    v_tag:=null; v_names:='{}';
    -- Resolve only the native drafts documented in P1 and the exact tag.
    -- Do NOT add the tag to a shared contact: multiple bookings/channel roles
    -- may belong to the same contact. No actual automation engine is invoked.
    if new.role='parceiros' and v_event='booking.pending' then
      v_tag:='Aprovação Pendente';
      v_names:=array['Kiesse — Nova reserva pendente (alerta parceiro)','Kiesse — Alerta SLA aprovação parceiro'];
    elsif new.role='clientes' and v_event='payment.reference_created' then
      v_tag:='Aguarda Multicaixa';
      v_names:=array['Kiesse — Reserva aprovada (resumo e referência Multicaixa)'];
    elsif new.role='clientes' and v_event='payment.paid' then
      v_tag:='Pago';
      v_names:=array['Kiesse — Pagamento Multicaixa confirmado'];
    elsif new.role='clientes' and v_event in ('booking.rejected','booking.expired') then
      v_tag:='Recusada/Expirada';
      v_names:=array['Kiesse — Reserva recusada ou expirada'];
    end if;
    select coalesce(array_agg(a.id order by a.id),'{}'::uuid[]) into v_candidates
      from public.automations a
      join public.tags t on t.account_id=a.account_id and t.id::text=a.trigger_config->>'tag_id'
      where a.account_id=new.account_id and not a.is_active
        and a.trigger_type='tag_added' and a.name=any(v_names) and t.name=v_tag;
    insert into public.kiesse_booking_automation_events
      (account_id,booking_id,role,test_mode,event_type,revision,amount_minor,candidate_automation_ids)
    values(new.account_id,new.booking_id,new.role,new.test_mode,v_event,new.revision,new.shadow_amount_minor,v_candidates)
    on conflict(account_id,booking_id,role,test_mode,event_type) do nothing;
  end loop;
  return new;
end;
$$;
revoke all on function public.capture_kiesse_booking_shadow_events() from public,anon,authenticated;
grant execute on function public.capture_kiesse_booking_shadow_events() to service_role;
create trigger capture_kiesse_booking_shadow_events
  after insert or update of shadow_approval,shadow_payment,shadow_has_reference,shadow_amount_minor
  on public.kiesse_booking_projection
  for each row execute function public.capture_kiesse_booking_shadow_events();

create or replace function public.sync_kiesse_booking(
  p_account_id uuid, p_booking_id bigint, p_role text, p_test_mode boolean,
  p_revision bigint, p_fingerprint text, p_phone text, p_approval text,
  p_payment text, p_amount_minor bigint, p_has_reference boolean
) returns jsonb language plpgsql security invoker
set search_path = public, pg_temp as $$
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
    );
  if not found or exists (select 1 from public.whatsapp_config where account_id = p_account_id) then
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
$$;
revoke all on function public.sync_kiesse_booking(uuid,bigint,text,boolean,bigint,text,text,text,text,bigint,boolean) from public,anon,authenticated;
grant execute on function public.sync_kiesse_booking(uuid,bigint,text,boolean,bigint,text,text,text,text,bigint,boolean) to service_role;
commit;

