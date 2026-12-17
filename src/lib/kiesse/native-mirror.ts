import { createHmac, timingSafeEqual } from 'node:crypto'

export const MAX_BODY = 32768
export const MIRROR_WINDOW_SECONDS = 300

export type MirrorConfig = { secret: string; accountId: string; phoneNumberId: string }
export type MirrorEvent = {
  phone_number_id: string
  wamid: string
  contact_phone: string
  direction: 'inbound' | 'outbound'
  text: string
  created_at: string
  ai_generated: boolean
}

export function mirrorConfig(env: Readonly<Record<string, string | undefined>> = process.env): MirrorConfig | null {
  const secret = env.KIESSE_MIRROR_SECRET
  const accountId = env.KIESSE_MIRROR_ACCOUNT_ID
  const phoneNumberId = env.KIESSE_MIRROR_PHONE_NUMBER_ID
  if (env.KIESSE_MIRROR_ENABLED !== 'true' || !secret || secret.length < 32 ||
      !accountId || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(accountId) ||
      !phoneNumberId || !/^\d{5,32}$/.test(phoneNumberId)) return null
  return { secret, accountId, phoneNumberId }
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

export function parseMirrorEvent(raw: Uint8Array, expectedPhoneId: string,
  now = Date.now()): MirrorEvent | null {
  if (raw.byteLength > MAX_BODY) return null
  try {
    const event = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw))
    if (!event || typeof event !== 'object' || Array.isArray(event) ||
        event.phone_number_id !== expectedPhoneId ||
        typeof event.wamid !== 'string' || !/^wamid\.[A-Za-z0-9_+\/=-]{1,506}$/.test(event.wamid) ||
        typeof event.contact_phone !== 'string' || !/^\+[1-9]\d{7,14}$/.test(event.contact_phone) ||
        !['inbound', 'outbound'].includes(event.direction) ||
        typeof event.text !== 'string' || !event.text.trim() || event.text.length > 10000 ||
        typeof event.created_at !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(event.created_at) ||
        typeof event.ai_generated !== 'boolean' ||
        (event.direction === 'inbound' && event.ai_generated)) return null
    const created = Date.parse(event.created_at)
    if (!Number.isFinite(created) || created < Date.UTC(2020, 0, 1) || created > now + 300000) return null
    return {
      phone_number_id: event.phone_number_id,
      wamid: event.wamid,
      contact_phone: event.contact_phone,
      direction: event.direction,
      text: event.text,
      created_at: new Date(created).toISOString(),
      ai_generated: event.ai_generated,
    }
  } catch {
    return null
  }
}
