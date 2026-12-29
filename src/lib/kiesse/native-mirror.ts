import { createHmac, timingSafeEqual } from 'node:crypto'

export const MAX_BODY = 32768
export const MIRROR_WINDOW_SECONDS = 300

export type MirrorConfig = {
  secret: string
  accountId: string
  phoneNumberId: string
  phoneNumberIds: string[]
}

export type MirrorMessageEvent = {
  event_type: 'message'
  phone_number_id: string
  wamid: string
  contact_phone: string
  direction: 'inbound' | 'outbound'
  text: string
  created_at: string
  ai_generated: boolean
  /** Present only on replies written by a CRM agent. */
  agent_reply_id?: string
}

export type MirrorStatusEvent = {
  event_type: 'status'
  phone_number_id: string
  wamid: string
  status: 'sent' | 'delivered' | 'read' | 'failed'
  created_at: string
  agent_reply_id?: string
  error_code?: number | null
  error_title?: string | null
  error_details?: string | null
}

export const QUOTE_EVENT_ACTIONS = ['quote_viewed', 'quote_expired', 'booking_requested'] as const
export type QuoteEventAction = (typeof QUOTE_EVENT_ACTIONS)[number]

export const QUOTE_EVENT_CATEGORIES = ['space', 'hotel', 'tour', 'event', 'boat', 'car'] as const
export type QuoteEventCategory = (typeof QUOTE_EVENT_CATEGORIES)[number]

export type MirrorQuoteEvent = {
  event_type: 'quote_event'
  schema_version: 1
  phone_number_id: string
  action: QuoteEventAction
  quote_id: string
  booking_id: number | null
  category: QuoteEventCategory
  object_id: number
  channel: string
  contact_phone_hash: string
  occurred_at: string
}

export const HANDOFF_STATE_CHANNELS = ['clientes', 'parceiros'] as const
export type HandoffStateChannel = (typeof HANDOFF_STATE_CHANNELS)[number]

export type MirrorHandoffStateEvent = {
  event_type: 'handoff_state'
  phone_number_id: string
  channel: HandoffStateChannel
  contact_phone: string
  conversation_id: string | null
  paused: boolean
  operation_id: string
  occurred_at: string
}

export type MirrorEvent = MirrorMessageEvent | MirrorStatusEvent | MirrorQuoteEvent | MirrorHandoffStateEvent

const UUID_RE = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i
const ISO_UTC_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/
const MIN_EVENT_MS = Date.UTC(2020, 0, 1)
const MAX_POSITIVE_INT = 999_999_999_999

function parseIsoUtcTimestamp(value: unknown, now: number): string | null {
  if (typeof value !== 'string' || !ISO_UTC_RE.test(value)) return null
  const ms = Date.parse(value)
  if (!Number.isFinite(ms) || ms < MIN_EVENT_MS || ms > now + 300000) return null
  return new Date(ms).toISOString()
}

function isPositiveInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= MAX_POSITIVE_INT
}

function parsePhoneIds(env: Readonly<Record<string, string | undefined>>): string[] {
  const raw = [env.KIESSE_MIRROR_PHONE_NUMBER_IDS ?? '', env.KIESSE_MIRROR_PHONE_NUMBER_ID ?? '']
    .join(',')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  const unique = Array.from(new Set(raw))
  if (unique.length === 0 || unique.some((id) => !/^\d{5,32}$/.test(id))) return []
  return unique
}

export function mirrorConfig(env: Readonly<Record<string, string | undefined>> = process.env): MirrorConfig | null {
  const secret = env.KIESSE_MIRROR_SECRET
  const accountId = env.KIESSE_MIRROR_ACCOUNT_ID
  const phoneNumberIds = parsePhoneIds(env)
  if (env.KIESSE_MIRROR_ENABLED !== 'true' || !secret || secret.length < 32 ||
      !accountId || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(accountId) ||
      phoneNumberIds.length === 0) return null
  return { secret, accountId, phoneNumberId: phoneNumberIds[0], phoneNumberIds }
}

export function verifyMirrorSignature(raw: Uint8Array, timestamp: string, signature: string,
  secret: string, nowSeconds = Math.floor(Date.now() / 1000)): boolean {
  if (raw.byteLength > MAX_BODY || !/^\d{10}$/.test(timestamp) ||
      Math.abs(nowSeconds - Number(timestamp)) > MIRROR_WINDOW_SECONDS ||
      !/^[a-f0-9]{64}$/i.test(signature)) return false
  const expected = createHmac('sha256', secret)
    .update('kiesse-native-mirror-v1.' + timestamp + '.').update(raw).digest()
  return timingSafeEqual(expected, Buffer.from(signature, 'hex'))
}

export function parseMirrorEvent(raw: Uint8Array, allowedPhoneIds: string | readonly string[],
  now = Date.now()): MirrorEvent | null {
  if (raw.byteLength > MAX_BODY) return null
  const allowed = Array.isArray(allowedPhoneIds) ? allowedPhoneIds : [allowedPhoneIds]
  if (allowed.length === 0) return null
  try {
    const event = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw))
    if (!event || typeof event !== 'object' || Array.isArray(event) ||
        typeof event.phone_number_id !== 'string' || !allowed.includes(event.phone_number_id)) return null

    if (event.event_type === 'handoff_state') {
      const occurredAt = parseIsoUtcTimestamp(event.occurred_at, now)
      if (!occurredAt) return null
      if (typeof event.channel !== 'string' || !(HANDOFF_STATE_CHANNELS as readonly string[]).includes(event.channel)) return null
      if (typeof event.contact_phone !== 'string' || !/^\+[1-9]\d{7,14}$/.test(event.contact_phone)) return null
      if (typeof event.paused !== 'boolean') return null
      if (typeof event.operation_id !== 'string' || !UUID_RE.test(event.operation_id)) return null
      const convId = event.conversation_id === undefined || event.conversation_id === null || event.conversation_id === ''
        ? null
        : (typeof event.conversation_id === 'string' && UUID_RE.test(event.conversation_id) ? event.conversation_id.toLowerCase() : undefined)
      if (convId === undefined) return null

      return {
        event_type: 'handoff_state',
        phone_number_id: event.phone_number_id,
        channel: event.channel as HandoffStateChannel,
        contact_phone: event.contact_phone,
        conversation_id: convId,
        paused: event.paused,
        operation_id: event.operation_id.toLowerCase(),
        occurred_at: occurredAt,
      }
    }

    if (event.event_type === 'quote_event') {
      const occurredAt = parseIsoUtcTimestamp(event.occurred_at, now)
      if (!occurredAt) return null
      if (event.schema_version !== 1) return null
      if (typeof event.action !== 'string' || !(QUOTE_EVENT_ACTIONS as readonly string[]).includes(event.action)) return null
      if (typeof event.quote_id !== 'string' || !/^[A-Za-z0-9._:-]{4,128}$/.test(event.quote_id)) return null
      if (event.booking_id !== undefined && event.booking_id !== null && !isPositiveInt(event.booking_id)) return null
      if (typeof event.category !== 'string' || !(QUOTE_EVENT_CATEGORIES as readonly string[]).includes(event.category)) return null
      if (!isPositiveInt(event.object_id)) return null
      if (typeof event.channel !== 'string' || !/^[a-z0-9._-]{2,64}$/.test(event.channel)) return null
      if (typeof event.contact_phone_hash !== 'string' || !/^[a-f0-9]{16,128}$/i.test(event.contact_phone_hash)) return null

      return {
        event_type: 'quote_event',
        schema_version: 1,
        phone_number_id: event.phone_number_id,
        action: event.action as QuoteEventAction,
        quote_id: event.quote_id,
        booking_id: event.booking_id ?? null,
        category: event.category as QuoteEventCategory,
        object_id: event.object_id,
        channel: event.channel,
        contact_phone_hash: event.contact_phone_hash.toLowerCase(),
        occurred_at: occurredAt,
      }
    }

    if (typeof event.wamid !== 'string' || !/^wamid\.[A-Za-z0-9_+\/=-]{1,506}$/.test(event.wamid)) return null
    const createdAt = parseIsoUtcTimestamp(event.created_at, now)
    if (!createdAt) return null

    if (event.event_type === 'status') {
      if (!['sent', 'delivered', 'read', 'failed'].includes(event.status)) return null
      const str = (v: unknown, max: number) => (typeof v === 'string' && v ? v.slice(0, max) : null)
      return {
        ...(typeof event.agent_reply_id === 'string' && UUID_RE.test(event.agent_reply_id) ? {
          agent_reply_id: event.agent_reply_id.toLowerCase(),
          error_code: Number.isInteger(event.error_code) && event.error_code >= 0 && event.error_code <= 2147483647 ? event.error_code : null,
          error_title: str(event.error_title, 255),
          error_details: str(event.error_details, 500),
        } : {}),
        event_type: 'status',
        phone_number_id: event.phone_number_id,
        wamid: event.wamid,
        status: event.status,
        created_at: createdAt,
      }
    }

    if (event.event_type !== undefined && event.event_type !== 'message') return null
    if (typeof event.contact_phone !== 'string' || !/^\+[1-9]\d{7,14}$/.test(event.contact_phone) ||
        !['inbound', 'outbound'].includes(event.direction) ||
        typeof event.text !== 'string' || !event.text.trim() || event.text.length > 10000 ||
        typeof event.ai_generated !== 'boolean' ||
        (event.direction === 'inbound' && event.ai_generated)) return null

    return {
      ...(event.direction === 'outbound' && typeof event.agent_reply_id === 'string' && UUID_RE.test(event.agent_reply_id)
        ? { agent_reply_id: event.agent_reply_id.toLowerCase() } : {}),
      event_type: 'message',
      phone_number_id: event.phone_number_id,
      wamid: event.wamid,
      contact_phone: event.contact_phone,
      direction: event.direction,
      text: event.text,
      created_at: createdAt,
      ai_generated: event.ai_generated,
    }
  } catch {
    return null
  }
}
