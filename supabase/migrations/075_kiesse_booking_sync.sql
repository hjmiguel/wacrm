-- Signed snapshots from Mbanji. This migration does not send WhatsApp or charge.
begin;
create table if not exists public.kiesse_booking_projection (
  account_id uuid not null references public.accounts(id) on delete cascade,
  booking_id bigint not null check (booking_id > 0),
  role text not null check (role in ('clientes','parceiros')),
  test_mode boolean not null,
  revision bigint not null check (revision > 0),
  fingerprint text not null check (fingerprint ~ '^[a-f0-9]{64}$'),
  deal_id uuid not null unique references public.deals(id) on delete restrict,
  updated_at timestamptz not null default now(),
  primary key (account_id, booking_id, role, test_mode)
);
alter table public.kiesse_booking_projection enable row level security;
revoke all on public.kiesse_booking_projection from public, anon, authenticated;
grant select, insert, update on public.kiesse_booking_projection to service_role;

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
  insert into public.kiesse_booking_projection (account_id,booking_id,role,test_mode,revision,fingerprint,deal_id)
    values (p_account_id,p_booking_id,p_role,p_test_mode,p_revision,p_fingerprint,v_deal)
    on conflict(account_id,booking_id,role,test_mode) do update
    set revision=excluded.revision,fingerprint=excluded.fingerprint,updated_at=now();
  return jsonb_build_object('state','synced');
end;
$$;
revoke all on function public.sync_kiesse_booking(uuid,bigint,text,boolean,bigint,text,text,text,text,bigint,boolean) from public,anon,authenticated;
grant execute on function public.sync_kiesse_booking(uuid,bigint,text,boolean,bigint,text,text,text,text,bigint,boolean) to service_role;
commit;
