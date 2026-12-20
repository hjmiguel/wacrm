import { createHmac } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';

export const HANDOFF_SIGNATURE_PREFIX = 'kiesse-handoff-v1';

const HANDOFF_TAG_NORMALIZED = new Set([
  'human_handoff',
  'handoff',
  'atendimento_humano',
  'escalado_humano',
  'pausar_ia',
]);

export function normalizeTagToken(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

export function isHandoffTagName(name: string | null | undefined): boolean {
  if (!name) return false;
  const normalized = normalizeTagToken(name);
  if (HANDOFF_TAG_NORMALIZED.has(normalized)) return true;
  return normalized.includes('human_handoff') || normalized.includes('atendimento_humano');
}

export function buildHandoffSignature(
  secret: string,
  timestamp: string,
  rawBody: string
): string {
  return createHmac('sha256', secret)
    .update(`${HANDOFF_SIGNATURE_PREFIX}.${timestamp}.${rawBody}`)
    .digest('hex');
}

export type KiesseChannel = 'clientes' | 'parceiros';

export function isKiesseChannel(channel: unknown): channel is KiesseChannel {
  return channel === 'clientes' || channel === 'parceiros';
}

export function channelFromMirrorLabel(label: string): KiesseChannel | null {
  const normalized = label.trim().toLowerCase();
  if (normalized === 'clientes 501') return 'clientes';
  if (normalized === 'parceiros 050') return 'parceiros';
  return null;
}

export async function getMirrorHandoffChannels(db: SupabaseClient, accountId: string) {
  const { data, error } = await db.from('kiesse_mirror_accounts')
    .select('channel_label, enabled').eq('account_id', accountId);
  if (error) throw new Error('mirror_scope_unavailable');
  const rows = data ?? [];
  const channels = [...new Set(rows.filter(row => row.enabled)
    .map(row => channelFromMirrorLabel(row.channel_label))
    .filter(isKiesseChannel))];
  return { mirrored: rows.length > 0, channels };
}

export interface MbanjiHandoffSyncInput {
  phone: string;
  paused: boolean;
  reason?: string | null;
  conversationId: string;
  channel: KiesseChannel;
}

export interface MbanjiHandoffSyncResult {
  synced: boolean;
  skipped?: boolean;
  status?: number;
  error?: string;
}

/**
 * Best-effort HMAC-signed notification to mbanji.ao so the native Kiesse AI
 * webhook respects human handoff pauses created in the CRM.
 * Never throws: if unconfigured or unreachable, returns a structured result.
 */
export async function syncHandoffToMbanji(
  input: MbanjiHandoffSyncInput,
  fetchImpl: typeof fetch = fetch
): Promise<MbanjiHandoffSyncResult> {
  if (!isKiesseChannel(input.channel)) return { synced: false, error: 'invalid_channel' };
  const url = process.env.KIESSE_HANDOFF_SYNC_URL?.trim();
  const secret = process.env.KIESSE_HANDOFF_SYNC_SECRET?.trim();
  if (!url || !secret) {
    return { synced: false, skipped: true };
  }

  const digits = input.phone.replace(/\D+/g, '');
  if (digits.length < 8) {
    return { synced: false, skipped: true, error: 'invalid_phone' };
  }

  const timestamp = String(Math.floor(Date.now() / 1000));
  const payload = {
    version: 1,
    phone: digits,
    paused: input.paused,
    reason: input.reason ?? (input.paused ? 'crm_handoff' : 'crm_resumed'),
    conversation_id: input.conversationId,
    channel: input.channel,
  };
  const rawBody = JSON.stringify(payload);
  const signature = buildHandoffSignature(secret, timestamp, rawBody);

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Kiesse-Timestamp': timestamp,
        'X-Kiesse-Signature': signature,
      },
      body: rawBody,
      signal: controller.signal,
    }).finally(() => clearTimeout(timer));

    if (!res.ok) {
      return { synced: false, status: res.status, error: `http_${res.status}` };
    }
    return { synced: true, status: res.status };
  } catch (err) {
    return {
      synced: false,
      error: err instanceof Error ? err.message : 'network_error',
    };
  }
}

export async function pauseContactConversationsOnHandoffTag(
  db: SupabaseClient,
  input: {
    accountId: string;
    contactId: string;
    tagId: string;
    userId?: string | null;
    reason?: string;
    scopeDb: SupabaseClient;
  }
): Promise<{ pausedCount: number; matchedTag: boolean }> {
  const { data: tag } = await db
    .from('tags')
    .select('id, name')
    .eq('id', input.tagId)
    .eq('account_id', input.accountId)
    .maybeSingle();

  if (!tag || !isHandoffTagName(tag.name)) {
    return { pausedCount: 0, matchedTag: false };
  }

  // A contact-wide tag cannot identify a native channel. Require the
  // operator to use the explicit channel buttons on mirrored workspaces.
  if ((await getMirrorHandoffChannels(input.scopeDb, input.accountId)).mirrored) {
    return { pausedCount: 0, matchedTag: true };
  }

  const nowIso = new Date().toISOString();
  const reason = input.reason ?? `tag:${normalizeTagToken(tag.name)}`;

  const { data: convs, error } = await db
    .from('conversations')
    .update({
      ai_autoreply_disabled: true,
      human_handoff_at: nowIso,
      human_handoff_by: input.userId ?? null,
      human_handoff_reason: reason,
    })
    .eq('account_id', input.accountId)
    .eq('contact_id', input.contactId)
    .in('status', ['open', 'pending'])
    .select('id');

  if (error) {
    console.error('[kiesse/handoff] failed to pause on handoff tag:', error.message);
    return { pausedCount: 0, matchedTag: true };
  }

  const rows = convs ?? [];
  return { pausedCount: rows.length, matchedTag: true };
}
