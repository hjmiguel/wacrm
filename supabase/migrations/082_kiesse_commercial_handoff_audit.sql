-- Commercial human-handoff audit and operation-id deduplication.
-- Strictly additive: never sends WhatsApp messages or activates CRM P3.
begin;

create table if not exists public.kiesse_commercial_handoff_events (
  operation_id uuid primary key,
  account_id uuid not null references public.accounts(id) on delete cascade,
  conversation_id uuid references public.conversations(id) on delete set null,
  channel text not null check (channel in ('clientes', 'parceiros')),
  reason text not null,
  booking_ref text,
  target_phone text,
  notification_status text not null check (
    notification_status in (
      'recorded',
      'sent',
      'suppressed_paused',
      'suppressed_disabled',
      'suppressed_not_pilot',
      'meta_window_closed',
      'target_not_configured',
      'failed'
    )
  ),
  occurred_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_kiesse_commercial_handoff_account_conv
  on public.kiesse_commercial_handoff_events (account_id, conversation_id, created_at desc);

alter table public.kiesse_commercial_handoff_events enable row level security;
revoke all on public.kiesse_commercial_handoff_events from public, anon, authenticated;
grant select, insert, update on public.kiesse_commercial_handoff_events to service_role;

-- Idempotently records a commercial handoff event by operation_id and pauses
-- only the originating channel in kiesse_channel_handoffs (without touching
-- the other channel or enabling any CRM outbound sender).
create or replace function public.record_kiesse_commercial_handoff(
  p_account_id uuid,
  p_operation_id uuid,
  p_contact_phone text,
  p_channel text,
  p_reason text,
  p_booking_ref text,
  p_target_phone text,
  p_notification_status text,
  p_occurred_at timestamptz
) returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_conv_id uuid;
  v_inserted integer;
  v_digits text;
begin
  if p_channel not in ('clientes', 'parceiros') then
    raise exception 'invalid channel';
  end if;

  v_digits := regexp_replace(coalesce(p_contact_phone, ''), '\D+', '', 'g');

  select c.id
    into v_conv_id
    from public.conversations c
    join public.contacts ct on ct.id = c.contact_id
   where c.account_id = p_account_id
     and regexp_replace(coalesce(ct.phone, ''), '\D+', '', 'g') = v_digits
   order by c.last_message_at desc nulls last, c.created_at desc
   limit 1;

  insert into public.kiesse_commercial_handoff_events (
    operation_id,
    account_id,
    conversation_id,
    channel,
    reason,
    booking_ref,
    target_phone,
    notification_status,
    occurred_at
  ) values (
    p_operation_id,
    p_account_id,
    v_conv_id,
    p_channel,
    left(trim(coalesce(p_reason, 'Pedido de apoio comercial')), 160),
    nullif(left(trim(coalesce(p_booking_ref, '')), 64), ''),
    nullif(regexp_replace(coalesce(p_target_phone, ''), '\D+', '', 'g'), ''),
    p_notification_status,
    coalesce(p_occurred_at, now())
  )
  on conflict (operation_id) do nothing;

  get diagnostics v_inserted = row_count;

  if v_inserted = 0 then
    select conversation_id
      into v_conv_id
      from public.kiesse_commercial_handoff_events
     where operation_id = p_operation_id;

    return jsonb_build_object(
      'ok', true,
      'state', 'duplicate',
      'operation_id', p_operation_id,
      'conversation_id', v_conv_id,
      'channel', p_channel
    );
  end if;

  if v_conv_id is not null then
    insert into public.kiesse_channel_handoffs (
      conversation_id,
      channel,
      paused,
      operation_id,
      sync_status,
      requested_at,
      confirmed_at
    ) values (
      v_conv_id,
      p_channel,
      true,
      p_operation_id,
      'confirmed',
      coalesce(p_occurred_at, now()),
      now()
    )
    on conflict (conversation_id, channel) do update set
      paused = true,
      operation_id = excluded.operation_id,
      sync_status = 'confirmed',
      requested_at = excluded.requested_at,
      confirmed_at = now();
  end if;

  return jsonb_build_object(
    'ok', true,
    'state', 'recorded',
    'operation_id', p_operation_id,
    'conversation_id', v_conv_id,
    'channel', p_channel,
    'paused', true
  );
end;
$$;

revoke all on function public.record_kiesse_commercial_handoff(uuid,uuid,text,text,text,text,text,text,timestamptz) from public, anon, authenticated;
grant execute on function public.record_kiesse_commercial_handoff(uuid,uuid,text,text,text,text,text,text,timestamptz) to service_role;

commit;
