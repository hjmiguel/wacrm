-- Native mirror threads share a contact; store handoff separately per channel.
-- Do not change mirror receipts, conversation uniqueness, or CRM transport.
begin;
create table public.kiesse_channel_handoffs (
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  channel text not null check (channel in ('clientes','parceiros')),
  paused boolean,
  operation_id uuid not null,
  sync_status text not null check (sync_status in ('pending','confirmed','uncertain')),
  requested_at timestamptz not null default now(),
  confirmed_at timestamptz,
  requested_by uuid references auth.users(id) on delete set null,
  primary key (conversation_id, channel)
);
alter table public.kiesse_channel_handoffs enable row level security;
revoke all on public.kiesse_channel_handoffs from public, anon, authenticated;
grant select, insert, update on public.kiesse_channel_handoffs to service_role;

-- Atomically claim one operation for a channel. No concurrent opposite actions.
create function public.claim_kiesse_channel_handoff(
  p_conversation_id uuid, p_channel text, p_operation_id uuid, p_user_id uuid
) returns boolean language plpgsql security invoker set search_path = public, pg_temp as $$
declare n integer;
begin
  insert into public.kiesse_channel_handoffs
    (conversation_id, channel, operation_id, sync_status, requested_by)
  values (p_conversation_id, p_channel, p_operation_id, 'pending', p_user_id)
  on conflict (conversation_id, channel) do update set
    operation_id = excluded.operation_id, sync_status = 'pending',
    requested_at = now(), requested_by = excluded.requested_by
  where kiesse_channel_handoffs.sync_status <> 'pending'
     or kiesse_channel_handoffs.requested_at < now() - interval '2 minutes';
  get diagnostics n = row_count;
  return n = 1;
end;
$$;
revoke all on function public.claim_kiesse_channel_handoff(uuid,text,uuid,uuid) from public, anon, authenticated;
grant execute on function public.claim_kiesse_channel_handoff(uuid,text,uuid,uuid) to service_role;
commit;
