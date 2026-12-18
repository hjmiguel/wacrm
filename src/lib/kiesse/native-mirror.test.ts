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
})
