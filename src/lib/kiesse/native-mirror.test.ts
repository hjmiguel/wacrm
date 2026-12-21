import { describe, expect, it } from 'vitest'
import { createHmac } from 'node:crypto'
import { mirrorConfig, parseMirrorEvent, verifyMirrorSignature, MAX_BODY } from './native-mirror'

const now = 1800000000
const secret = 'test-only-secret-not-for-production'
const phoneId = '123456789'
const partnerPhoneId = '987654321'
const payload = {
  phone_number_id: phoneId,
  wamid: 'wamid.example-123',
  contact_phone: '+15550102030',
  direction: 'inbound',
  text: 'Olá, teste',
  created_at: new Date(now * 1000).toISOString(),
  ai_generated: false,
}
const quotePayload = {
  event_type: 'quote_event',
  schema_version: 1,
  phone_number_id: phoneId,
  action: 'quote_viewed',
  quote_id: 'a1b2c3d4e5f60718293a4b5c6d7e8f90',
  category: 'car',
  object_id: 52,
  channel: 'whatsapp_viewer',
  contact_phone_hash: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
  occurred_at: new Date(now * 1000).toISOString(),
}
const bytes = (event: unknown = payload) => Buffer.from(JSON.stringify(event))
const signed = (raw: Uint8Array, timestamp = String(now)) => createHmac('sha256', secret)
  .update('kiesse-native-mirror-v1.' + timestamp + '.').update(raw).digest('hex')

describe('native Kiesse mirror validation', () => {
  it('is disabled without explicit valid configuration', () => {
    expect(mirrorConfig({})).toBeNull()
    expect(mirrorConfig({ KIESSE_MIRROR_ENABLED: 'true' })).toBeNull()
    expect(mirrorConfig({
      KIESSE_MIRROR_ENABLED: 'true', KIESSE_MIRROR_SECRET: secret,
      KIESSE_MIRROR_ACCOUNT_ID: '11111111-1111-1111-1111-111111111111',
      KIESSE_MIRROR_PHONE_NUMBER_ID: phoneId,
    })?.phoneNumberIds).toEqual([phoneId])
    expect(mirrorConfig({
      KIESSE_MIRROR_ENABLED: 'true', KIESSE_MIRROR_SECRET: secret,
      KIESSE_MIRROR_ACCOUNT_ID: '11111111-1111-1111-1111-111111111111',
      KIESSE_MIRROR_PHONE_NUMBER_IDS: phoneId + ',' + partnerPhoneId,
    })?.phoneNumberIds).toEqual([phoneId, partnerPhoneId])
    expect(mirrorConfig({
      KIESSE_MIRROR_ENABLED: 'true', KIESSE_MIRROR_SECRET: secret,
      KIESSE_MIRROR_ACCOUNT_ID: '11111111-1111-1111-1111-111111111111',
      KIESSE_MIRROR_PHONE_NUMBER_IDS: phoneId + ',invalid',
    })).toBeNull()
  })
  it('authenticates exact raw bytes and rejects tampering', () => {
    const raw = bytes()
    const sig = signed(raw)
    expect(verifyMirrorSignature(raw, String(now), sig, secret, now)).toBe(true)
    expect(verifyMirrorSignature(bytes({ ...payload, text: 'changed' }), String(now), sig, secret, now)).toBe(false)
    expect(verifyMirrorSignature(raw, String(now), 'not-hex', secret, now)).toBe(false)
    expect(verifyMirrorSignature(raw, String(now), sig, secret, now + 301)).toBe(false)
    expect(verifyMirrorSignature(Buffer.alloc(MAX_BODY + 1), String(now), sig, secret, now)).toBe(false)
  })
  it('accepts valid multi-channel events and isolates channel identity', () => {
    expect(parseMirrorEvent(bytes(), [phoneId, partnerPhoneId], now * 1000)).toEqual({
      event_type: 'message',
      ...payload,
    })
    expect(parseMirrorEvent(bytes({ ...payload, phone_number_id: partnerPhoneId }), [phoneId, partnerPhoneId], now * 1000)?.phone_number_id).toBe(partnerPhoneId)
    expect(parseMirrorEvent(bytes(), '999999999', now * 1000)).toBeNull()
    expect(parseMirrorEvent(bytes({ ...payload, direction: 'other' }), phoneId, now * 1000)).toBeNull()
    expect(parseMirrorEvent(bytes({ ...payload, ai_generated: true }), phoneId, now * 1000)).toBeNull()
    expect(parseMirrorEvent(bytes({ ...payload, wamid: 'no-meta-id' }), phoneId, now * 1000)).toBeNull()
    expect(parseMirrorEvent(bytes({ ...payload, contact_phone: '1234' }), phoneId, now * 1000)).toBeNull()
  })
  it('accepts valid delivery status events and rejects invalid statuses', () => {
    const statusEvt = {
      event_type: 'status',
      phone_number_id: partnerPhoneId,
      wamid: 'wamid.example-456',
      status: 'delivered',
      created_at: new Date(now * 1000).toISOString(),
    }
    expect(parseMirrorEvent(bytes(statusEvt), [phoneId, partnerPhoneId], now * 1000)).toEqual(statusEvt)
    expect(parseMirrorEvent(bytes({ ...statusEvt, status: 'bogus' }), [phoneId, partnerPhoneId], now * 1000)).toBeNull()
    expect(parseMirrorEvent(bytes({ ...statusEvt, phone_number_id: '999999999' }), [phoneId, partnerPhoneId], now * 1000)).toBeNull()
  })
  it('accepts valid quote_event v1 payloads across all actions and categories', () => {
    expect(parseMirrorEvent(bytes(quotePayload), [phoneId, partnerPhoneId], now * 1000)).toEqual({
      ...quotePayload,
      booking_id: null,
    })
    expect(parseMirrorEvent(bytes({
      ...quotePayload,
      action: 'quote_expired',
      category: 'hotel',
    }), [phoneId, partnerPhoneId], now * 1000)).toEqual({
      ...quotePayload,
      action: 'quote_expired',
      category: 'hotel',
      booking_id: null,
    })
    expect(parseMirrorEvent(bytes({
      ...quotePayload,
      action: 'booking_requested',
      booking_id: 1000099,
      category: 'space',
      contact_phone_hash: quotePayload.contact_phone_hash.toUpperCase(),
    }), [phoneId, partnerPhoneId], now * 1000)).toEqual({
      ...quotePayload,
      action: 'booking_requested',
      booking_id: 1000099,
      category: 'space',
    })
  })
  it('rejects malformed quote_event payloads', () => {
    expect(parseMirrorEvent(bytes({ ...quotePayload, schema_version: 2 }), phoneId, now * 1000)).toBeNull()
    expect(parseMirrorEvent(bytes({ ...quotePayload, action: 'quote_deleted' }), phoneId, now * 1000)).toBeNull()
    expect(parseMirrorEvent(bytes({ ...quotePayload, category: 'flight' }), phoneId, now * 1000)).toBeNull()
    expect(parseMirrorEvent(bytes({ ...quotePayload, object_id: 0 }), phoneId, now * 1000)).toBeNull()
    expect(parseMirrorEvent(bytes({ ...quotePayload, booking_id: -5 }), phoneId, now * 1000)).toBeNull()
    expect(parseMirrorEvent(bytes({ ...quotePayload, quote_id: 'ab' }), phoneId, now * 1000)).toBeNull()
    expect(parseMirrorEvent(bytes({ ...quotePayload, contact_phone_hash: '+244900000000' }), phoneId, now * 1000)).toBeNull()
    expect(parseMirrorEvent(bytes({ ...quotePayload, channel: 'BAD CHANNEL' }), phoneId, now * 1000)).toBeNull()
    expect(parseMirrorEvent(bytes({ ...quotePayload, occurred_at: '2026-12-20' }), phoneId, now * 1000)).toBeNull()
    expect(parseMirrorEvent(bytes({ ...quotePayload, phone_number_id: '999999999' }), phoneId, now * 1000)).toBeNull()
  })
  it('accepts valid handoff_state payloads and rejects malformed ones', () => {
    const handoffPayload = {
      event_type: 'handoff_state' as const,
      phone_number_id: phoneId,
      channel: 'clientes' as const,
      contact_phone: '+244900000001',
      conversation_id: 'C3B08758-FE4C-400E-BF18-B96989795328',
      paused: true,
      operation_id: 'D5E7136F-A2D2-47D3-A92D-3F07C8C77DB5',
      occurred_at: new Date(now * 1000).toISOString(),
    }
    expect(parseMirrorEvent(bytes(handoffPayload), [phoneId, partnerPhoneId], now * 1000)).toEqual({
      ...handoffPayload,
      conversation_id: handoffPayload.conversation_id.toLowerCase(),
      operation_id: handoffPayload.operation_id.toLowerCase(),
    })
    expect(parseMirrorEvent(bytes({ ...handoffPayload, conversation_id: null, channel: 'parceiros', paused: false }), [phoneId, partnerPhoneId], now * 1000)).toEqual({
      ...handoffPayload,
      conversation_id: null,
      channel: 'parceiros',
      paused: false,
      operation_id: handoffPayload.operation_id.toLowerCase(),
    })
    expect(parseMirrorEvent(bytes({ ...handoffPayload, channel: 'all' }), [phoneId, partnerPhoneId], now * 1000)).toBeNull()
    expect(parseMirrorEvent(bytes({ ...handoffPayload, paused: 'yes' }), [phoneId, partnerPhoneId], now * 1000)).toBeNull()
    expect(parseMirrorEvent(bytes({ ...handoffPayload, operation_id: 'not-a-uuid' }), [phoneId, partnerPhoneId], now * 1000)).toBeNull()
    expect(parseMirrorEvent(bytes({ ...handoffPayload, conversation_id: 'bad-id' }), [phoneId, partnerPhoneId], now * 1000)).toBeNull()
    expect(parseMirrorEvent(bytes({ ...handoffPayload, contact_phone: '244900000001' }), [phoneId, partnerPhoneId], now * 1000)).toBeNull()
  })
})
