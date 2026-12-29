-- Respostas de agentes pelo canal de origem da conversa (Configuração Primeiro).
-- Aditiva e inerte: nenhuma linha é criada e o valor por omissão é desligado.
-- Não altera o trigger de protecção do espelho, as funções de espelho existentes
-- nem qualquer envio automático.
begin;

create table if not exists public.kiesse_agent_reply_settings (
  account_id uuid not null references public.accounts(id) on delete cascade,
  phone_number_id text not null check (phone_number_id ~ '^[0-9]{5,32}$'),
  enabled boolean not null default false,
  pause_ai_on_reply boolean not null default true,
  dedupe_seconds integer not null default 120 check (dedupe_seconds between 10 and 3600),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (account_id, phone_number_id)
);

create table if not exists public.kiesse_agent_reply_settings_audit (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  phone_number_id text not null,
  actor_user_id uuid references auth.users(id) on delete set null,
  previous_state jsonb,
  new_state jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists kiesse_agent_reply_audit_account_idx
  on public.kiesse_agent_reply_settings_audit (account_id, created_at desc);

create table if not exists public.kiesse_agent_replies (
  operation_id uuid primary key,
  account_id uuid not null references public.accounts(id) on delete cascade,
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  phone_number_id text not null,
  agent_id uuid references auth.users(id) on delete set null,
  body text not null,
  status text not null default 'pending' check (status in ('pending','sent','failed','rejected','uncertain')),
  wamid text,
  message_id uuid references public.messages(id) on delete set null,
  error_code integer,
  error_title text,
  error_details text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists kiesse_agent_replies_conversation_idx on public.kiesse_agent_replies (conversation_id);
create index if not exists kiesse_agent_replies_account_idx on public.kiesse_agent_replies (account_id);
create index if not exists kiesse_agent_replies_message_idx on public.kiesse_agent_replies (message_id);
create index if not exists kiesse_agent_replies_agent_idx on public.kiesse_agent_replies (agent_id);

alter table public.kiesse_agent_reply_settings enable row level security;
alter table public.kiesse_agent_reply_settings_audit enable row level security;
alter table public.kiesse_agent_replies enable row level security;
revoke all on public.kiesse_agent_reply_settings, public.kiesse_agent_reply_settings_audit, public.kiesse_agent_replies
  from public, anon, authenticated;
grant select, insert, update on public.kiesse_agent_reply_settings to service_role;
grant select, insert on public.kiesse_agent_reply_settings_audit to service_role;
grant select, insert, update on public.kiesse_agent_replies to service_role;

-- Alteração e auditoria na mesma transacção.
create or replace function public.set_kiesse_agent_reply_setting(
  p_account_id uuid, p_phone_number_id text, p_enabled boolean,
  p_pause_ai boolean, p_dedupe_seconds integer, p_user_id uuid
) returns jsonb language plpgsql security invoker set search_path = public, pg_temp as $$
declare v_prev jsonb; v_new jsonb;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_account_id::text, 712026));
  select to_jsonb(s) into v_prev from public.kiesse_agent_reply_settings s
    where account_id = p_account_id and phone_number_id = p_phone_number_id;
  -- Só se cria um parâmetro para uma conta e canal espelhados, ligado ou desligado.
  -- Única excepção: desligar um parâmetro já existente depois de removido o espelho.
  if not exists (
    select 1 from public.kiesse_mirror_accounts
    where account_id = p_account_id and phone_number_id = p_phone_number_id
  ) and not (p_enabled is false and v_prev is not null) then
    raise exception 'mirror channel unavailable';
  end if;
  if p_enabled and not exists (
    select 1 from public.kiesse_mirror_accounts
    where account_id = p_account_id and phone_number_id = p_phone_number_id and enabled
  ) then
    raise exception 'mirror channel unavailable';
  end if;
  insert into public.kiesse_agent_reply_settings as s
    (account_id, phone_number_id, enabled, pause_ai_on_reply, dedupe_seconds, updated_by)
  values (p_account_id, p_phone_number_id, p_enabled, p_pause_ai, p_dedupe_seconds, p_user_id)
  on conflict (account_id, phone_number_id) do update set
    enabled = excluded.enabled, pause_ai_on_reply = excluded.pause_ai_on_reply,
    dedupe_seconds = excluded.dedupe_seconds, updated_by = excluded.updated_by, updated_at = now()
  returning to_jsonb(s) into v_new;
  insert into public.kiesse_agent_reply_settings_audit
    (account_id, phone_number_id, actor_user_id, previous_state, new_state)
  values (p_account_id, p_phone_number_id, p_user_id, v_prev, v_new);
  return v_new;
end;
$$;

-- Origem = canal da última mensagem recebida. Sem registo de espelho => caminho directo actual.
create or replace function public.resolve_kiesse_agent_reply_route(
  p_account_id uuid, p_conversation_id uuid
) returns jsonb language plpgsql stable security invoker set search_path = public, pg_temp as $$
declare v_at timestamptz; v_wamid text; v_channel text; v_origins integer; v_set record;
begin
  if not exists (select 1 from public.kiesse_agent_reply_settings where account_id = p_account_id and enabled) then
    return jsonb_build_object('route', 'direct');
  end if;

  select m.created_at, m.message_id into v_at, v_wamid
  from public.messages m join public.conversations c on c.id = m.conversation_id
  where c.id = p_conversation_id and c.account_id = p_account_id and m.sender_type = 'customer'
  order by m.created_at desc nulls last, m.id desc limit 1;
  if not found then
    return jsonb_build_object('route', 'direct');
  end if;

  select count(distinct coalesce(r.phone_number_id, '')) into v_origins
  from public.messages m
  left join public.kiesse_mirror_receipts r on r.wamid = m.message_id and r.account_id = p_account_id
  where m.conversation_id = p_conversation_id and m.sender_type = 'customer' and m.created_at = v_at;
  if v_origins > 1 then
    return jsonb_build_object('route', 'ambiguous');
  end if;

  select r.phone_number_id into v_channel from public.kiesse_mirror_receipts r
    where r.wamid = v_wamid and r.account_id = p_account_id;
  if v_channel is null then
    return jsonb_build_object('route', 'direct');
  end if;

  select s.pause_ai_on_reply, s.dedupe_seconds, a.channel_label, coalesce(a.enabled, false) as mirror_enabled
    into v_set
  from public.kiesse_agent_reply_settings s
  left join public.kiesse_mirror_accounts a
    on a.account_id = s.account_id and a.phone_number_id = s.phone_number_id
  where s.account_id = p_account_id and s.phone_number_id = v_channel and s.enabled;
  if not found then
    return jsonb_build_object('route', 'direct');
  end if;

  return jsonb_build_object(
    'route', case when v_set.mirror_enabled then 'mirror' else 'unavailable' end,
    'phone_number_id', v_channel, 'channel_label', v_set.channel_label,
    'inbound_wamid', v_wamid, 'inbound_at', floor(extract(epoch from v_at))::bigint,
    'pause_ai_on_reply', v_set.pause_ai_on_reply, 'dedupe_seconds', v_set.dedupe_seconds);
end;
$$;

-- Grava (uma só vez) a resposta como mensagem de agente ligada ao canal espelhado.
create or replace function public.record_kiesse_agent_reply(
  p_account_id uuid, p_operation_id uuid, p_phone_number_id text, p_wamid text
) returns jsonb language plpgsql security invoker set search_path = public, pg_temp as $$
declare v_op public.kiesse_agent_replies; v_msg uuid;
begin
  if p_wamid is null or length(p_wamid) > 512 or p_wamid !~ '^wamid\.[A-Za-z0-9_+/=-]+$' then
    raise exception 'invalid wamid';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_account_id::text, 712026));
  select * into v_op from public.kiesse_agent_replies
    where operation_id = p_operation_id and account_id = p_account_id and phone_number_id = p_phone_number_id
    for update;
  if not found then
    return jsonb_build_object('duplicate', false, 'updated', false, 'found', false);
  end if;
  if v_op.wamid is not null then
    if v_op.wamid <> p_wamid then raise exception 'operation already recorded'; end if;
    return jsonb_build_object('duplicate', true, 'found', true, 'message_id', v_op.message_id);
  end if;

  insert into public.kiesse_mirror_receipts (phone_number_id, wamid, account_id)
    values (p_phone_number_id, p_wamid, p_account_id) on conflict (phone_number_id, wamid) do nothing;

  insert into public.messages (conversation_id, sender_type, sender_id, content_type, content_text,
    message_id, status, created_at, ai_generated)
  values (v_op.conversation_id, 'agent', v_op.agent_id, 'text', v_op.body, p_wamid, 'sent', v_op.created_at, false)
  on conflict (conversation_id, message_id) do update set
    sender_type = 'agent', sender_id = excluded.sender_id, content_text = excluded.content_text, ai_generated = false
  returning id into v_msg;

  update public.conversations set
    last_message_text = case when last_message_at is null or last_message_at <= v_op.created_at then v_op.body else last_message_text end,
    last_message_at = greatest(last_message_at, v_op.created_at),
    updated_at = now()
  where id = v_op.conversation_id and account_id = p_account_id;

  update public.kiesse_agent_replies set status = 'sent', wamid = p_wamid, message_id = v_msg, updated_at = now()
    where operation_id = p_operation_id;
  return jsonb_build_object('duplicate', false, 'found', true, 'message_id', v_msg);
end;
$$;

-- Estado final, com código de erro, só para respostas de agentes.
create or replace function public.apply_kiesse_agent_reply_status(
  p_account_id uuid, p_operation_id uuid, p_phone_number_id text, p_wamid text, p_status text,
  p_error_code integer default null, p_error_title text default null, p_error_details text default null
) returns jsonb language plpgsql security invoker set search_path = public, pg_temp as $$
declare v_rec jsonb; v_res jsonb; v_msg uuid;
begin
  v_rec := public.record_kiesse_agent_reply(p_account_id, p_operation_id, p_phone_number_id, p_wamid);
  if not (v_rec->>'found')::boolean then
    return jsonb_build_object('updated', false);
  end if;
  v_res := public.mirror_kiesse_status(p_account_id, p_phone_number_id, p_wamid, p_status);
  v_msg := (v_rec->>'message_id')::uuid;
  if p_status = 'failed' and v_msg is not null then
    update public.messages set error_code = p_error_code,
      error_title = left(coalesce(p_error_title, 'Erro da Meta'), 255),
      error_details = left(p_error_details, 500)
    where id = v_msg and status = 'failed';
    if found then
      update public.kiesse_agent_replies set status = 'failed', error_code = p_error_code,
        error_title = left(p_error_title, 255), error_details = left(p_error_details, 500), updated_at = now()
      where operation_id = p_operation_id;
    end if;
  end if;
  return v_res;
end;
$$;

revoke all on function public.set_kiesse_agent_reply_setting(uuid,text,boolean,boolean,integer,uuid) from public, anon, authenticated;
revoke all on function public.resolve_kiesse_agent_reply_route(uuid,uuid) from public, anon, authenticated;
revoke all on function public.record_kiesse_agent_reply(uuid,uuid,text,text) from public, anon, authenticated;
revoke all on function public.apply_kiesse_agent_reply_status(uuid,uuid,text,text,text,integer,text,text) from public, anon, authenticated;
grant execute on function public.set_kiesse_agent_reply_setting(uuid,text,boolean,boolean,integer,uuid) to service_role;
grant execute on function public.resolve_kiesse_agent_reply_route(uuid,uuid) to service_role;
grant execute on function public.record_kiesse_agent_reply(uuid,uuid,text,text) to service_role;
grant execute on function public.apply_kiesse_agent_reply_status(uuid,uuid,text,text,text,integer,text,text) to service_role;
commit;
