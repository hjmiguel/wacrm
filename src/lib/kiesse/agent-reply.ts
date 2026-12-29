import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { buildHandoffSignature, channelFromMirrorLabel } from '@/lib/kiesse/handoff';
import { mirrorConfig } from '@/lib/kiesse/native-mirror';

// Respostas manuais de agentes pelo canal onde o contacto escreveu.
// Só actua quando um administrador liga o parâmetro desse canal no painel.

export const AGENT_REPLY_PURPOSE = 'kiesse-agent-reply-v1';
export const AGENT_REPLY_MAX_TEXT = 4096;
export const DEDUPE_MIN = 10;
export const DEDUPE_MAX = 3600;
export const DEDUPE_DEFAULT = 120;
const WINDOW_SECONDS = 86400;
const UUID_RE = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

type Env = Readonly<Record<string, string | undefined>>;

export class AgentReplyError extends Error {
  constructor(readonly code: string, message: string, readonly status: number) {
    super(message);
    this.name = 'AgentReplyError';
  }
}

export function isOperationId(v: unknown): v is string {
  return typeof v === 'string' && UUID_RE.test(v);
}

/** Nome visível do canal, sem sufixos numéricos. */
export function agentReplyChannelName(label: string | null | undefined): string {
  const ch = channelFromMirrorLabel(label ?? '');
  if (ch === 'clientes') return 'canal cliente';
  if (ch === 'parceiros') return 'canal anfitrião';
  return 'canal de origem';
}

export function agentReplyScope(accountId: string, env: Env = process.env) {
  const cfg = mirrorConfig(env);
  return cfg && cfg.accountId.toLowerCase() === accountId.toLowerCase() ? cfg : null;
}

export function agentReplyBridge(env: Env = process.env): { url: string; secret: string } | null {
  const base = env.KIESSE_HANDOFF_SYNC_URL?.trim();
  const secret = env.KIESSE_HANDOFF_SYNC_SECRET?.trim() ?? '';
  if (!base || secret.length < 16) return null;
  try {
    const u = new URL(base);
    if (u.protocol !== 'https:') return null;
    u.pathname = '/api/kiesse/crm/agent-reply';
    u.search = '';
    u.hash = '';
    return { url: u.toString(), secret };
  } catch {
    return null;
  }
}

type BridgeResult = { status: number; data: Record<string, unknown> | null };

/** Uma única tentativa. Nunca repete o pedido. */
export async function callAgentReplyBridge(
  payload: Record<string, unknown>,
  timeoutMs: number,
  fetchImpl: typeof fetch = fetch,
  env: Env = process.env,
): Promise<BridgeResult> {
  const bridge = agentReplyBridge(env);
  if (!bridge) return { status: 503, data: { ok: false, error: 'bridge_unconfigured' } };
  const ts = String(Math.floor(Date.now() / 1000));
  const raw = JSON.stringify({ purpose: AGENT_REPLY_PURPOSE, version: 1, nonce: randomUUID(), ...payload });
  try {
    const res = await fetchImpl(bridge.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Kiesse-Timestamp': ts,
        'X-Kiesse-Signature': buildHandoffSignature(bridge.secret, ts, raw),
      },
      body: raw,
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(timeoutMs),
    });
    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    return { status: res.status, data };
  } catch {
    return { status: 0, data: null };
  }
}

export interface AgentReplyRoute {
  phone_number_id: string;
  channel_label: string | null;
  inbound_wamid: string;
  inbound_at: number;
  pause_ai_on_reply: boolean;
  dedupe_seconds: number;
}

const UNAVAILABLE = 'Não foi possível confirmar o canal desta conversa. A mensagem não foi enviada; tente novamente dentro de instantes.';

/** Devolve null quando deve seguir o caminho actual. */
export async function resolveAgentReplyRoute(
  getDb: () => SupabaseClient,
  accountId: string,
  conversationId: string,
): Promise<AgentReplyRoute | null> {
  // Fora do workspace com espelho não há qualquer consulta adicional.
  if (!agentReplyScope(accountId)) return null;
  const { data, error } = await getDb().rpc('resolve_kiesse_agent_reply_route', {
    p_account_id: accountId,
    p_conversation_id: conversationId,
  });
  if (error) {
    // Migração ainda não aplicada: comportamento actual.
    if (error.code === 'PGRST202' || error.code === '42883') return null;
    throw new AgentReplyError('route_unavailable', UNAVAILABLE, 503);
  }
  const r = data as (AgentReplyRoute & { route?: string }) | null;
  if (!r || r.route === 'direct') return null;
  if (r.route === 'ambiguous') {
    throw new AgentReplyError('route_ambiguous', 'Este contacto escreveu ao mesmo tempo por dois canais. A mensagem não foi enviada; aguarde uma nova mensagem do contacto.', 409);
  }
  if (r.route !== 'mirror') throw new AgentReplyError('route_unavailable', UNAVAILABLE, 503);
  return r;
}

function closedMessage(name: string) {
  return 'A janela de 24 horas no ' + name + ' está fechada. A mensagem não foi enviada. Só é possível responder em texto depois de o contacto voltar a escrever.';
}
const UNCERTAIN = 'Não foi possível confirmar se a mensagem foi enviada. Não a reenvie já: aguarde um ou dois minutos e verifique se aparece na conversa.';

export interface AgentReplyInput {
  accountId: string;
  conversationId: string;
  agentId: string;
  phone: string | null;
  messageType: string;
  text?: string | null;
  replyToMessageId?: string | null;
  operationId?: string | null;
}

export async function sendAgentReply(
  db: SupabaseClient,
  route: AgentReplyRoute,
  input: AgentReplyInput,
  fetchImpl: typeof fetch = fetch,
): Promise<{ messageId: string; whatsappMessageId: string }> {
  const name = agentReplyChannelName(route.channel_label);
  if (input.messageType !== 'text') {
    throw new AgentReplyError('unsupported_type', 'Nesta conversa, a resposta pelo ' + name + ' só aceita texto. Modelos, imagens, ficheiros, áudio e mensagens interactivas ainda não são suportados. Nada foi enviado.', 422);
  }
  if (input.replyToMessageId) {
    throw new AgentReplyError('unsupported_quote', 'A citação de mensagens ainda não é suportada no ' + name + '. Retire a citação e envie de novo.', 422);
  }
  const text = input.text ?? '';
  if (!text.trim()) throw new AgentReplyError('bad_request', 'Escreva o texto da mensagem.', 400);
  if ([...text].length > AGENT_REPLY_MAX_TEXT) {
    throw new AgentReplyError('bad_request', 'A mensagem excede o limite de ' + AGENT_REPLY_MAX_TEXT + ' caracteres.', 400);
  }
  if (!input.phone) throw new AgentReplyError('bad_request', 'Este contacto não tem número de telefone válido.', 400);
  if (!agentReplyBridge()) throw new AgentReplyError('route_unavailable', UNAVAILABLE, 503);

  const operationId = (input.operationId ?? randomUUID()).toLowerCase();
  const table = () => db.from('kiesse_agent_replies');

  const { data: prior, error: priorErr } = await table()
    .select('account_id, conversation_id, phone_number_id, body, status, wamid, message_id')
    .eq('operation_id', operationId)
    .maybeSingle();
  if (priorErr) throw new AgentReplyError('route_unavailable', UNAVAILABLE, 503);
  if (prior) {
    if (prior.account_id !== input.accountId || prior.conversation_id !== input.conversationId || prior.body !== text) {
      throw new AgentReplyError('operation_conflict', 'Identificador de envio já utilizado noutra mensagem.', 409);
    }
    if (prior.status === 'sent' && prior.wamid && prior.message_id) {
      return { messageId: prior.message_id, whatsappMessageId: prior.wamid };
    }
    throw new AgentReplyError('operation_used', 'Este envio já foi processado e não foi repetido.', 409);
  }

  if (Math.floor(Date.now() / 1000) - route.inbound_at >= WINDOW_SECONDS) {
    throw new AgentReplyError('window_closed', closedMessage(name), 409);
  }

  const { error: insErr } = await table().insert({
    operation_id: operationId,
    account_id: input.accountId,
    conversation_id: input.conversationId,
    phone_number_id: route.phone_number_id,
    agent_id: input.agentId,
    body: text,
  });
  if (insErr) {
    if (insErr.code === '23505') throw new AgentReplyError('operation_used', 'Este envio já está em curso e não foi repetido.', 409);
    throw new AgentReplyError('route_unavailable', UNAVAILABLE, 503);
  }

  const mark = async (patch: Record<string, unknown>) => {
    // Só enquanto pendente: o espelho pode já ter confirmado o envio.
    await table().update({ ...patch, updated_at: new Date().toISOString() })
      .eq('operation_id', operationId).eq('status', 'pending');
  };

  const { status, data } = await callAgentReplyBridge({
    action: 'send',
    operation_id: operationId,
    phone_number_id: route.phone_number_id,
    conversation_id: input.conversationId,
    agent_id: input.agentId,
    phone: input.phone,
    message_type: 'text',
    text,
    inbound_wamid: route.inbound_wamid,
    inbound_at: route.inbound_at,
    dedupe_seconds: route.dedupe_seconds,
    pause_ai: route.pause_ai_on_reply,
  }, 25000, fetchImpl);

  if (status === 200 && data?.ok === true && typeof data.wamid === 'string') {
    const { data: rec, error } = await db.rpc('record_kiesse_agent_reply', {
      p_account_id: input.accountId,
      p_operation_id: operationId,
      p_phone_number_id: route.phone_number_id,
      p_wamid: data.wamid,
    });
    if (error || !rec?.message_id) {
      throw new AgentReplyError('db_error', 'A mensagem foi enviada, mas ainda não ficou registada no CRM. Não a reenvie; deverá aparecer na conversa dentro de instantes.', 500);
    }
    return { messageId: rec.message_id, whatsappMessageId: data.wamid };
  }

  const code = typeof data?.error === 'string' ? data.error : '';
  if (code === 'meta_error') {
    const errCode = typeof data?.error_code === 'number' ? data.error_code : null;
    const title = typeof data?.error_title === 'string' ? data.error_title : 'Erro da Meta';
    const details = typeof data?.error_details === 'string' ? data.error_details : null;
    await mark({ status: 'failed', error_code: errCode, error_title: title, error_details: details });
    throw new AgentReplyError('meta_error',
      'A Meta recusou a mensagem no ' + name + (errCode !== null ? ' (erro ' + errCode + ')' : '') + ': ' + title + (details ? ' — ' + details : ''), 502);
  }

  const rejected: Record<string, [string, number]> = {
    window_closed: [closedMessage(name), 409],
    duplicate_content: ['Uma mensagem igual foi enviada há instantes nesta conversa. Não foi repetida.', 409],
    operation_in_progress: ['Este envio já está em curso e não foi repetido.', 409],
    operation_conflict: ['Identificador de envio já utilizado noutra mensagem.', 409],
    unsupported_type: ['Este tipo de mensagem não é suportado no ' + name + '.', 422],
    inbound_not_found: [UNAVAILABLE, 503],
    inbound_mismatch: [UNAVAILABLE, 503],
    invalid_payload: [UNAVAILABLE, 503],
    invalid_signature: [UNAVAILABLE, 503],
    replay_detected: [UNAVAILABLE, 503],
    channel_not_allowed: [UNAVAILABLE, 503],
    mirror_unavailable: [UNAVAILABLE, 503],
    bridge_unconfigured: [UNAVAILABLE, 503],
    payload_too_large: ['A mensagem é demasiado longa.', 400],
  };
  const known = rejected[code] ?? (status === 429 || status === 404 ? [UNAVAILABLE, 503] as [string, number] : undefined);
  if (known) {
    await mark({ status: 'rejected', error_title: code || 'http_' + status });
    throw new AgentReplyError(code || 'route_unavailable', known[0], known[1]);
  }
  await mark({ status: 'uncertain' });
  throw new AgentReplyError('delivery_uncertain', UNCERTAIN, 504);
}

export interface AgentReplySettingInput {
  phone_number_id: string;
  enabled: boolean;
  pause_ai_on_reply: boolean;
  dedupe_seconds: number;
}

export function validateAgentReplySetting(body: unknown):
  { ok: true; value: AgentReplySettingInput } | { ok: false; errors: Record<string, string> } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { ok: false, errors: { body: 'Pedido inválido.' } };
  const b = body as Record<string, unknown>;
  const errors: Record<string, string> = {};
  const allowed = ['phone_number_id', 'enabled', 'pause_ai_on_reply', 'dedupe_seconds'];
  for (const k of Object.keys(b)) if (!allowed.includes(k)) errors[k] = 'Parâmetro não reconhecido.';
  if (typeof b.phone_number_id !== 'string' || !/^\d{5,32}$/.test(b.phone_number_id)) errors.phone_number_id = 'Canal inválido.';
  if (typeof b.enabled !== 'boolean') errors.enabled = 'Valor inválido.';
  if (typeof b.pause_ai_on_reply !== 'boolean') errors.pause_ai_on_reply = 'Valor inválido.';
  if (typeof b.dedupe_seconds !== 'number' || !Number.isInteger(b.dedupe_seconds) || b.dedupe_seconds < DEDUPE_MIN || b.dedupe_seconds > DEDUPE_MAX) {
    errors.dedupe_seconds = 'Indique um número inteiro entre ' + DEDUPE_MIN + ' e ' + DEDUPE_MAX + ' segundos.';
  }
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: b as unknown as AgentReplySettingInput };
}
