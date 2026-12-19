-- Reservation-scoped SLA reminders. Shadow planning only: no Meta or
-- automation execution; existing Mbanji worker remains the sole sender.
begin;
create table public.kiesse_booking_reminders (
  account_id uuid not null, booking_id bigint not null, role text not null,
  test_mode boolean not null check(test_mode),
  kind text not null check ((role='parceiros' and kind='approval') or (role='clientes' and kind='payment')),
  origin_event text not null check ((kind='approval' and origin_event='booking.pending') or
    (kind='payment' and origin_event='payment.reference_created')),
  due_at timestamptz not null, expires_at timestamptz not null check(expires_at>due_at),
  status text not null default 'scheduled' check(status in ('scheduled','shadow_due','cancelled','expired')),
  evaluated_at timestamptz,
  primary key(account_id,booking_id,role,test_mode,kind),
  foreign key(account_id,booking_id,role,test_mode,origin_event)
    references public.kiesse_booking_automation_events(account_id,booking_id,role,test_mode,event_type)
    on delete restrict
);
create index kiesse_reminders_due_idx on public.kiesse_booking_reminders(due_at,account_id) where status='scheduled';
alter table public.kiesse_booking_reminders enable row level security;
revoke all on public.kiesse_booking_reminders from public,anon,authenticated;
grant select,insert,update on public.kiesse_booking_reminders to service_role;

-- Scheduled only from NEW event receipts; never backfill old reservations.
create function public.schedule_kiesse_shadow_reminder() returns trigger
language plpgsql security invoker set search_path=public,pg_temp as $$
declare v_kind text; v_delay interval;
begin
  if new.role='parceiros' and new.event_type='booking.pending' then
    v_kind:='approval'; v_delay:=interval '2 hours';
  elsif new.role='clientes' and new.event_type='payment.reference_created' then
    v_kind:='payment'; v_delay:=interval '6 hours';
  else return new;
  end if;
  -- The current snapshot must still be eligible (e.g. reference + paid
  -- can arrive in the same revision; no payment reminder in that case).
  if not exists(select 1 from public.kiesse_booking_projection p
    where (p.account_id,p.booking_id,p.role,p.test_mode)=(new.account_id,new.booking_id,new.role,new.test_mode)
      and p.shadow_payment='unpaid'
      and ((v_kind='approval' and p.shadow_approval='pending') or
        (v_kind='payment' and p.shadow_approval='approved' and p.shadow_has_reference and p.shadow_amount_minor>0))) then
    return new;
  end if;
  insert into public.kiesse_booking_reminders
    (account_id,booking_id,role,test_mode,kind,origin_event,due_at,expires_at)
  values(new.account_id,new.booking_id,new.role,true,v_kind,new.event_type,
    new.created_at+v_delay,new.created_at+interval '24 hours')
  on conflict do nothing;
  return new;
end; $$;
revoke all on function public.schedule_kiesse_shadow_reminder() from public,anon,authenticated;
grant execute on function public.schedule_kiesse_shadow_reminder() to service_role;
create trigger schedule_kiesse_shadow_reminder after insert on public.kiesse_booking_automation_events
  for each row execute function public.schedule_kiesse_shadow_reminder();

-- Cancel immediately on an accepted state change. Once cancelled, never
-- resurrect a reminder from a regressive or repeated revision.
create function public.cancel_kiesse_shadow_reminder() returns trigger
language plpgsql security invoker set search_path=public,pg_temp as $$
begin
  if not new.test_mode then return new; end if;
  update public.kiesse_booking_reminders r set status='cancelled',evaluated_at=now()
    where (r.account_id,r.booking_id,r.role,r.test_mode)=(new.account_id,new.booking_id,new.role,new.test_mode)
      and r.status in ('scheduled','shadow_due')
      and not coalesce(new.shadow_payment='unpaid' and
        ((r.kind='approval' and new.shadow_approval='pending') or
         (r.kind='payment' and new.shadow_approval='approved' and new.shadow_has_reference and new.shadow_amount_minor>0)),false);
  return new;
end; $$;
revoke all on function public.cancel_kiesse_shadow_reminder() from public,anon,authenticated;
grant execute on function public.cancel_kiesse_shadow_reminder() to service_role;
create trigger cancel_kiesse_shadow_reminder after update on public.kiesse_booking_projection
  for each row execute function public.cancel_kiesse_shadow_reminder();

-- Safe to call periodically by a privileged cron worker. Same advisory
-- lock as sync, skip busy accounts, limit each batch, no external I/O.
create function public.tick_kiesse_shadow_reminders() returns integer
language plpgsql security invoker set search_path=public,pg_temp as $$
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
          where m.account_id=r.account_id and m.enabled and lower(m.channel_label) like r.role||' %')
        or exists(select 1 from public.whatsapp_config w where w.account_id=r.account_id)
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
end; $$;
revoke all on function public.tick_kiesse_shadow_reminders() from public,anon,authenticated;
grant execute on function public.tick_kiesse_shadow_reminders() to service_role;
-- Existing pg_cron only. No extension installation, production send or
-- external access. If absent, configure the tick explicitly after rollout.
do $$ begin
  if exists(select 1 from pg_extension where extname='pg_cron') then
    perform cron.schedule('kiesse-reminders-shadow','* * * * *','select public.tick_kiesse_shadow_reminders();');
  end if;
end $$;
commit;
