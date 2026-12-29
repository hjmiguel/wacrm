import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit';
import { supabaseAdmin } from '@/lib/ai/admin-client';
import {
  agentReplyBridge, agentReplyChannelName, agentReplyScope, callAgentReplyBridge,
  DEDUPE_DEFAULT, DEDUPE_MAX, DEDUPE_MIN, validateAgentReplySetting,
} from '@/lib/kiesse/agent-reply';

const HEADERS = { 'Cache-Control': 'no-store' };
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: HEADERS });

async function load(accountId: string) {
  const scope = agentReplyScope(accountId);
  if (!scope) return { channels: [], audit: [] };
  const db = supabaseAdmin();
  const [mirrors, settings, audit] = await Promise.all([
    db.from('kiesse_mirror_accounts').select('phone_number_id, channel_label, enabled').eq('account_id', accountId),
    db.from('kiesse_agent_reply_settings').select('phone_number_id, enabled, pause_ai_on_reply, dedupe_seconds, updated_at').eq('account_id', accountId),
    db.from('kiesse_agent_reply_settings_audit').select('phone_number_id, actor_user_id, previous_state, new_state, created_at')
      .eq('account_id', accountId).order('created_at', { ascending: false }).limit(10),
  ]);
  if (mirrors.error || settings.error || audit.error) return null;
  const actors = [...new Set((audit.data ?? []).map((a) => a.actor_user_id).filter(Boolean))];
  const names = new Map<string, string>();
  if (actors.length) {
    const { data } = await db.from('profiles').select('user_id, full_name').in('user_id', actors);
    for (const p of data ?? []) names.set(p.user_id, p.full_name);
  }
  const label = (id: string) => agentReplyChannelName((mirrors.data ?? []).find((m) => m.phone_number_id === id)?.channel_label);
  return {
    bounds: { dedupe_seconds: [DEDUPE_MIN, DEDUPE_MAX] },
    channels: (mirrors.data ?? []).filter((m) => scope.phoneNumberIds.includes(m.phone_number_id)).map((m) => {
      const s = (settings.data ?? []).find((x) => x.phone_number_id === m.phone_number_id);
      return {
        phone_number_id: m.phone_number_id,
        name: label(m.phone_number_id),
        available: Boolean(m.enabled && agentReplyBridge()),
        enabled: s?.enabled ?? false,
        pause_ai_on_reply: s?.pause_ai_on_reply ?? true,
        dedupe_seconds: s?.dedupe_seconds ?? DEDUPE_DEFAULT,
        updated_at: s?.updated_at ?? null,
      };
    }),
    audit: (audit.data ?? []).map((a) => ({
      name: label(a.phone_number_id),
      actor: names.get(a.actor_user_id) || 'Utilizador removido',
      previous: a.previous_state,
      next: a.new_state,
      created_at: a.created_at,
    })),
  };
}

export async function GET() {
  try {
    const { accountId } = await requireRole('admin');
    const data = await load(accountId);
    return data ? json(data) : json({ error: 'Configuração indisponível.' }, 503);
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function PATCH(request: Request) {
  try {
    const { accountId, userId } = await requireRole('admin');
    const limit = checkRateLimit(`kiesse-agent-reply:${userId}`, RATE_LIMITS.adminAction);
    if (!limit.success) return rateLimitResponse(limit);
    if (!(request.headers.get('content-type') ?? '').includes('application/json')) {
      return json({ error: 'Pedido inválido.' }, 415);
    }
    const checked = validateAgentReplySetting(await request.json().catch(() => null));
    if (!checked.ok) return json({ error: 'Verifique os valores indicados.', errors: checked.errors }, 422);
    const v = checked.value;

    const scope = agentReplyScope(accountId);
    if (!scope || !scope.phoneNumberIds.includes(v.phone_number_id)) return json({ error: 'Canal não encontrado.' }, 404);
    const db = supabaseAdmin();
    const { data: mirror, error: mErr } = await db.from('kiesse_mirror_accounts').select('enabled')
      .eq('account_id', accountId).eq('phone_number_id', v.phone_number_id).maybeSingle();
    if (mErr) return json({ error: 'Configuração indisponível.' }, 503);
    if (!mirror) return json({ error: 'Canal não encontrado.' }, 404);

    // Antes de ligar, confirma que o emissor está pronto. Não envia mensagens.
    if (v.enabled) {
      const probe = mirror.enabled
        ? await callAgentReplyBridge({ action: 'probe', phone_number_id: v.phone_number_id }, 8000)
        : null;
      if (!probe || probe.status !== 200 || probe.data?.ready !== true) {
        return json({ error: 'O emissor deste canal na mbanji.ao não está disponível. O parâmetro não foi ligado.' }, 409);
      }
    }

    const { error } = await db.rpc('set_kiesse_agent_reply_setting', {
      p_account_id: accountId,
      p_phone_number_id: v.phone_number_id,
      p_enabled: v.enabled,
      p_pause_ai: v.pause_ai_on_reply,
      p_dedupe_seconds: v.dedupe_seconds,
      p_user_id: userId,
    });
    if (error) return json({ error: 'Não foi possível guardar a configuração.' }, 503);
    return json((await load(accountId)) ?? { channels: [], audit: [] });
  } catch (err) {
    return toErrorResponse(err);
  }
}
