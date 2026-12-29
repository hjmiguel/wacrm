import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { buildHandoffSignature } from './handoff';
import { parseMirrorEvent } from './native-mirror';
import {
  AGENT_REPLY_PURPOSE, agentReplyBridge, agentReplyChannelName, resolveAgentReplyRoute,
  sendAgentReply, validateAgentReplySetting, type AgentReplyInput, type AgentReplyRoute,
} from './agent-reply';

const ACC = '00000000-0000-4000-8000-000000000001';
const CONV = '00000000-0000-4000-8000-000000000002';
const USR = '00000000-0000-4000-8000-000000000003';
const OP = '00000000-0000-4000-8000-000000000004';
const SECRET = 'test-only-secret-'.padEnd(40, 'x');

const route = (over: Partial<AgentReplyRoute> = {}): AgentReplyRoute => ({
  phone_number_id: '1111111111', channel_label: 'Clientes 501', inbound_wamid: 'wamid.IN',
  inbound_at: Math.floor(Date.now() / 1000) - 60, pause_ai_on_reply: true, dedupe_seconds: 120, ...over,
});
const input = (over: Partial<AgentReplyInput> = {}): AgentReplyInput => ({
  accountId: ACC, conversationId: CONV, agentId: USR, phone: '244900000001',
  messageType: 'text', text: 'Olá', operationId: OP, ...over,
});

function fakeDb(prior: unknown = null, rpcResult: unknown = { data: { message_id: 'm1' }, error: null }) {
  const updates: Record<string, unknown>[] = [];
  const b: Record<string, unknown> = {};
  Object.assign(b, {
    select: () => b, eq: () => b,
    maybeSingle: async () => ({ data: prior, error: null }),
    insert: async () => ({ error: null }),
    update: (v: Record<string, unknown>) => { updates.push(v); return b; },
    then: (r: (v: unknown) => unknown) => r({ error: null }),
  });
  const rpc = vi.fn(async () => rpcResult);
  return { db: { from: () => b, rpc } as unknown as SupabaseClient, rpc, updates };
}
const respond = (status: number, body: unknown) =>
  vi.fn(async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch & ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.stubEnv('KIESSE_MIRROR_ENABLED', 'true');
  vi.stubEnv('KIESSE_MIRROR_SECRET', SECRET);
  vi.stubEnv('KIESSE_MIRROR_ACCOUNT_ID', ACC);
  vi.stubEnv('KIESSE_MIRROR_PHONE_NUMBER_IDS', '1111111111');
  vi.stubEnv('KIESSE_HANDOFF_SYNC_URL', 'https://example.test/api/kiesse/handoff');
  vi.stubEnv('KIESSE_HANDOFF_SYNC_SECRET', SECRET);
});
afterEach(() => vi.unstubAllEnvs());

describe('resolução do canal', () => {
  it('não consulta nada fora do workspace espelhado', async () => {
    const get = vi.fn();
    expect(await resolveAgentReplyRoute(get, CONV, CONV)).toBeNull();
    expect(get).not.toHaveBeenCalled();
  });
  it('mantém o caminho actual quando desligado ou sem migração', async () => {
    for (const r of [{ data: { route: 'direct' }, error: null }, { data: null, error: { code: 'PGRST202' } }]) {
      expect(await resolveAgentReplyRoute(() => fakeDb(null, r).db, ACC, CONV)).toBeNull();
    }
  });
  it('devolve o canal espelhado quando ligado', async () => {
    const r = await resolveAgentReplyRoute(() => fakeDb(null, { data: { route: 'mirror', ...route() }, error: null }).db, ACC, CONV);
    expect(r?.phone_number_id).toBe('1111111111');
  });
  it('falha fechado em erro ou ambiguidade', async () => {
    await expect(resolveAgentReplyRoute(() => fakeDb(null, { data: null, error: { code: 'XX000' } }).db, ACC, CONV)).rejects.toMatchObject({ status: 503 });
    await expect(resolveAgentReplyRoute(() => fakeDb(null, { data: { route: 'ambiguous' }, error: null }).db, ACC, CONV)).rejects.toMatchObject({ status: 409 });
  });
});

describe('envio', () => {
  it('assina o pedido e regista a mensagem', async () => {
    const f = respond(200, { ok: true, wamid: 'wamid.OUT' });
    const { db, rpc } = fakeDb();
    expect(await sendAgentReply(db, route(), input(), f)).toEqual({ messageId: 'm1', whatsappMessageId: 'wamid.OUT' });
    const [url, init] = f.mock.calls[0] as unknown as [string, { body: string; headers: Record<string, string> }];
    expect(url).toBe('https://example.test/api/kiesse/crm/agent-reply');
    expect(init.headers['X-Kiesse-Signature']).toBe(buildHandoffSignature(SECRET, init.headers['X-Kiesse-Timestamp'], init.body));
    expect(JSON.parse(init.body)).toMatchObject({ purpose: AGENT_REPLY_PURPOSE, operation_id: OP, phone_number_id: '1111111111' });
    expect(rpc).toHaveBeenCalledWith('record_kiesse_agent_reply', expect.objectContaining({ p_wamid: 'wamid.OUT' }));
  });
  it('recusa janela fechada, tipos não suportados e citações sem chamar o emissor', async () => {
    const f = respond(200, {});
    const { db } = fakeDb();
    await expect(sendAgentReply(db, route({ inbound_at: 1 }), input(), f)).rejects.toThrow(/janela de 24 horas no canal cliente/);
    await expect(sendAgentReply(db, route(), input({ messageType: 'template' }), f)).rejects.toMatchObject({ status: 422 });
    await expect(sendAgentReply(db, route(), input({ replyToMessageId: OP }), f)).rejects.toMatchObject({ status: 422 });
    expect(f).not.toHaveBeenCalled();
  });
  it('não repete um operation_id já enviado', async () => {
    const f = respond(200, {});
    const { db } = fakeDb({ account_id: ACC, conversation_id: CONV, body: 'Olá', status: 'sent', wamid: 'wamid.A', message_id: 'm0' });
    expect((await sendAgentReply(db, route(), input(), f)).messageId).toBe('m0');
    await expect(sendAgentReply(db, route(), input({ text: 'outro' }), f)).rejects.toMatchObject({ code: 'operation_conflict' });
    expect(f).not.toHaveBeenCalled();
  });
  it('mostra o erro da Meta ao agente', async () => {
    const { db, updates } = fakeDb();
    await expect(sendAgentReply(db, route(), input(), respond(502, { ok: false, error: 'meta_error', error_code: 131026, error_title: 'Undeliverable' })))
      .rejects.toThrow(/erro 131026/);
    expect(updates[0]).toMatchObject({ status: 'failed', error_code: 131026 });
  });
  it('trata falha de rede como incerta e não repete', async () => {
    const f = vi.fn(async () => { throw new Error('net'); });
    const { db, updates } = fakeDb();
    await expect(sendAgentReply(db, route(), input(), f as unknown as typeof fetch)).rejects.toMatchObject({ status: 504 });
    expect(f).toHaveBeenCalledTimes(1);
    expect(updates[0]).toMatchObject({ status: 'uncertain' });
  });
});

describe('configuração e espelho', () => {
  it('valida os parâmetros', () => {
    const ok = { phone_number_id: '1111111111', enabled: false, pause_ai_on_reply: true, dedupe_seconds: 120 };
    expect(validateAgentReplySetting(ok).ok).toBe(true);
    expect(validateAgentReplySetting({ ...ok, dedupe_seconds: 5 }).ok).toBe(false);
    expect(validateAgentReplySetting({ ...ok, enabled: 'yes' }).ok).toBe(false);
    expect(validateAgentReplySetting({ ...ok, extra: 1 }).ok).toBe(false);
  });
  it('exige HTTPS e usa nomes de canal sem números', () => {
    expect(agentReplyBridge({ KIESSE_HANDOFF_SYNC_URL: 'http://x.test', KIESSE_HANDOFF_SYNC_SECRET: SECRET })).toBeNull();
    expect(agentReplyChannelName('Clientes 501')).toBe('canal cliente');
    expect(agentReplyChannelName('Parceiros 050')).toBe('canal anfitrião');
  });
  it('aceita o código de erro no estado espelhado', () => {
    const ev = { event_type: 'status', phone_number_id: '1111111111', wamid: 'wamid.A', status: 'failed', created_at: new Date().toISOString(), agent_reply_id: OP, error_code: 131047, error_title: 't' };
    expect(parseMirrorEvent(Buffer.from(JSON.stringify(ev)), ['1111111111'])).toMatchObject({ agent_reply_id: OP, error_code: 131047, error_details: null });
  });
});
