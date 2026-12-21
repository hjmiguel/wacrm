import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createHmac } from 'node:crypto'

const rpcMock = vi.fn()
const fromMock = vi.fn()

vi.mock('@/lib/ai/admin-client', () => ({
  supabaseAdmin: () => ({
    rpc: rpcMock,
    from: fromMock,
  }),
}))

import { POST } from './route'

const SECRET = 'test-only-mirror-secret-32-chars-minimum'
const ACCOUNT_ID = '11111111-1111-1111-1111-111111111111'
const PHONE_ID = '123456789'

function makeSignedRequest(body: unknown, opts?: { signature?: string; timestamp?: string }) {
  const nowSec = Math.floor(Date.now() / 1000)
  const timestamp = opts?.timestamp ?? String(nowSec)
  const raw = Buffer.from(JSON.stringify(body), 'utf8')
  const signature = opts?.signature ?? createHmac('sha256', SECRET)
    .update('kiesse-native-mirror-v1.' + timestamp + '.')
    .update(raw)
    .digest('hex')

  return new Request('https://crm.mbanji.ao/api/kiesse/mirror', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-kiesse-timestamp': timestamp,
      'x-kiesse-signature': signature,
    },
    body: raw,
  })
}

describe('POST /api/kiesse/mirror', () => {
  const originalEnv = { ...process.env }

  beforeEach(() => {
    vi.clearAllMocks()
    process.env.KIESSE_MIRROR_ENABLED = 'true'
    process.env.KIESSE_MIRROR_SECRET = SECRET
    process.env.KIESSE_MIRROR_ACCOUNT_ID = ACCOUNT_ID
    process.env.KIESSE_MIRROR_PHONE_NUMBER_IDS = PHONE_ID
    process.env.KIESSE_MIRROR_PILOT_PHONE = '+244900000001'
    process.env.KIESSE_MIRROR_PILOT_QUOTE_HASH = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'
  })

  afterEach(() => {
    process.env = { ...originalEnv }
  })

  it('ingests quote_viewed, quote_expired, and booking_requested via mirror_kiesse_quote_event without touching pipelines', async () => {
    const nowIso = new Date().toISOString()
    const base = {
      event_type: 'quote_event',
      schema_version: 1,
      phone_number_id: PHONE_ID,
      quote_id: 'qt_1234567890abcdef',
      category: 'car',
      object_id: 52,
      channel: 'whatsapp_viewer',
      contact_phone_hash: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
      occurred_at: nowIso,
    }

    for (const [action, bookingId] of [
      ['quote_viewed', null],
      ['quote_expired', null],
      ['booking_requested', 1000123],
    ] as const) {
      rpcMock.mockResolvedValueOnce({
        data: {
          ok: true,
          event_type: 'quote_event',
          schema_version: 1,
          event_id: '22222222-2222-2222-2222-222222222222',
          deduplicated: false,
          action,
          quote_id: base.quote_id,
          booking_id: bookingId,
        },
        error: null,
      })

      const payload = bookingId === null ? { ...base, action } : { ...base, action, booking_id: bookingId }
      const res = await POST(makeSignedRequest(payload))
      expect(res.status).toBe(200)
      const json = await res.json()
      expect(json.ok).toBe(true)
      expect(json.action).toBe(action)
      expect(json.deduplicated).toBe(false)
      expect(rpcMock).toHaveBeenLastCalledWith('mirror_kiesse_quote_event', {
        p_account_id: ACCOUNT_ID,
        p_phone_number_id: PHONE_ID,
        p_schema_version: 1,
        p_action: action,
        p_quote_id: base.quote_id,
        p_booking_id: bookingId,
        p_category: 'car',
        p_object_id: 52,
        p_channel: 'whatsapp_viewer',
        p_contact_phone_hash: base.contact_phone_hash,
        p_occurred_at: nowIso,
      })
    }

    expect(fromMock).not.toHaveBeenCalled()
  })

  it('handles idempotent replay of quote_event without error', async () => {
    const nowIso = new Date().toISOString()
    process.env.KIESSE_MIRROR_PILOT_QUOTE_HASH = 'abcdef0123456789abcdef0123456789'
    rpcMock.mockResolvedValueOnce({
      data: {
        ok: true,
        event_type: 'quote_event',
        schema_version: 1,
        event_id: '22222222-2222-2222-2222-222222222222',
        deduplicated: true,
        action: 'quote_viewed',
        quote_id: 'qt_replay_001',
        booking_id: null,
      },
      error: null,
    })

    const res = await POST(makeSignedRequest({
      event_type: 'quote_event',
      schema_version: 1,
      phone_number_id: PHONE_ID,
      action: 'quote_viewed',
      quote_id: 'qt_replay_001',
      category: 'hotel',
      object_id: 14,
      channel: 'whatsapp_viewer',
      contact_phone_hash: 'abcdef0123456789abcdef0123456789',
      occurred_at: nowIso,
    }))

    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.deduplicated).toBe(true)
    expect(rpcMock).toHaveBeenCalledTimes(1)
  })

  it('rejects signed non-pilot messages before any database call', async () => {
    const message = {event_type:'message',phone_number_id:PHONE_ID,wamid:'wamid.outside',contact_phone:'+244900000002',
      direction:'inbound',text:'Outside pilot',created_at:new Date().toISOString(),ai_generated:false}
    const res = await POST(makeSignedRequest(message))
    expect(res.status).toBe(403)
    expect(rpcMock).not.toHaveBeenCalled()
    expect(fromMock).not.toHaveBeenCalled()
  })
  it('rejects signed quotes whose source hash is outside the pilot', async () => {
    const res = await POST(makeSignedRequest({event_type:'quote_event',schema_version:1,phone_number_id:PHONE_ID,
      action:'booking_requested',quote_id:'qt_outside',category:'hotel',object_id:14,channel:'whatsapp_viewer',
      contact_phone_hash:'f'.repeat(64),occurred_at:new Date().toISOString()}))
    expect(res.status).toBe(403)
    expect(rpcMock).not.toHaveBeenCalled()
    expect(fromMock).not.toHaveBeenCalled()
  })
  it('fails closed when the pilot phone is not configured', async () => {
    delete process.env.KIESSE_MIRROR_PILOT_PHONE
    const res=await POST(makeSignedRequest({event_type:'status',phone_number_id:PHONE_ID,wamid:'wamid.unknown',
      status:'delivered',created_at:new Date().toISOString()}))
    expect(res.status).toBe(403)
    expect(rpcMock).not.toHaveBeenCalled()
  })

  it('rejects invalid HMAC signature with 401', async () => {
    const res = await POST(makeSignedRequest(
      { event_type: 'quote_event' },
      { signature: '0'.repeat(64) },
    ))
    expect(res.status).toBe(401)
    expect(rpcMock).not.toHaveBeenCalled()
  })

  it('rejects invalid quote_event payload with 422', async () => {
    const res = await POST(makeSignedRequest({
      event_type: 'quote_event',
      schema_version: 99,
      phone_number_id: PHONE_ID,
      action: 'quote_viewed',
      quote_id: 'qt_invalid',
      category: 'car',
      object_id: 52,
      channel: 'whatsapp_viewer',
      contact_phone_hash: 'abcdef0123456789abcdef0123456789',
      occurred_at: new Date().toISOString(),
    }))
    expect(res.status).toBe(422)
    expect(rpcMock).not.toHaveBeenCalled()
  })

  it('preserves regression behavior for message and status events', async () => {
    const nowIso = new Date().toISOString()

    rpcMock.mockResolvedValueOnce({ data: { ok: true, id: 'msg-1' }, error: null })
    const msgRes = await POST(makeSignedRequest({
      event_type: 'message',
      phone_number_id: PHONE_ID,
      wamid: 'wamid.msg-1',
      contact_phone: '+244900000001',
      direction: 'inbound',
      text: 'Olá',
      created_at: nowIso,
      ai_generated: false,
    }))
    expect(msgRes.status).toBe(200)
    expect(rpcMock).toHaveBeenLastCalledWith('mirror_kiesse_event', {
      p_account_id: ACCOUNT_ID,
      p_phone_number_id: PHONE_ID,
      p_wamid: 'wamid.msg-1',
      p_contact_phone: '+244900000001',
      p_direction: 'inbound',
      p_body: 'Olá',
      p_created_at: nowIso,
      p_ai_generated: false,
    })

    rpcMock.mockResolvedValueOnce({ data: { ok: true, status: 'delivered' }, error: null })
    const statusRes = await POST(makeSignedRequest({
      event_type: 'status',
      phone_number_id: PHONE_ID,
      wamid: 'wamid.msg-1',
      status: 'delivered',
      created_at: nowIso,
    }))
    expect(statusRes.status).toBe(200)
    expect(rpcMock).toHaveBeenLastCalledWith('mirror_kiesse_status', {
      p_account_id: ACCOUNT_ID,
      p_phone_number_id: PHONE_ID,
      p_wamid: 'wamid.msg-1',
      p_status: 'delivered',
    })
  })
  it('syncs handoff_state into kiesse_channel_handoffs for the originating channel only and ignores stale replays', async () => {
    const nowIso = new Date().toISOString()
    const convId = 'c3b08758-fe4c-400e-bf18-b96989795328'
    const opId = 'd5e7136f-a2d2-47d3-a92d-3f07c8c77db5'
    const upsertMock = vi.fn().mockResolvedValue({ error: null })

    fromMock.mockImplementation((table: string) => {
      if (table === 'conversations') {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: vi.fn().mockResolvedValue({ data: { id: convId }, error: null }),
              }),
            }),
          }),
        }
      }
      if (table === 'kiesse_channel_handoffs') {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: { confirmed_at: '2026-12-20T13:10:28.000Z', operation_id: '11111111-1111-1111-1111-111111111110' },
                  error: null,
                }),
              }),
            }),
          }),
          upsert: upsertMock,
        }
      }
      throw new Error('Unexpected table: ' + table)
    })

    const res = await POST(makeSignedRequest({
      event_type: 'handoff_state',
      phone_number_id: PHONE_ID,
      channel: 'clientes',
      contact_phone: '+244900000001',
      conversation_id: convId,
      paused: true,
      operation_id: opId,
      occurred_at: nowIso,
    }))
    expect(res.status).toBe(200)
    await expect(res.json()).resolves.toEqual({
      updated: true,
      channel: 'clientes',
      paused: true,
      conversation_id: convId,
    })
    expect(upsertMock).toHaveBeenCalledWith(
      {
        conversation_id: convId,
        channel: 'clientes',
        paused: true,
        operation_id: opId,
        sync_status: 'confirmed',
        requested_at: nowIso,
        confirmed_at: nowIso,
      },
      { onConflict: 'conversation_id,channel' }
    )
    expect(rpcMock).not.toHaveBeenCalled()

    // Stale replay (older than confirmed_at) must not overwrite
    upsertMock.mockClear()
    const olderIso = new Date(Date.now() - 60_000).toISOString()
    const newerIso = new Date().toISOString()
    fromMock.mockImplementation((table: string) => {
      if (table === 'conversations') {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: vi.fn().mockResolvedValue({ data: { id: convId }, error: null }),
              }),
            }),
          }),
        }
      }
      if (table === 'kiesse_channel_handoffs') {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: { confirmed_at: newerIso, operation_id: '22222222-2222-2222-2222-222222222222' },
                  error: null,
                }),
              }),
            }),
          }),
          upsert: upsertMock,
        }
      }
      throw new Error('Unexpected table: ' + table)
    })

    const staleRes = await POST(makeSignedRequest({
      event_type: 'handoff_state',
      phone_number_id: PHONE_ID,
      channel: 'clientes',
      contact_phone: '+244900000001',
      conversation_id: convId,
      paused: false,
      operation_id: '33333333-3333-3333-3333-333333333333',
      occurred_at: olderIso,
    }))
    expect(staleRes.status).toBe(200)
    await expect(staleRes.json()).resolves.toEqual({
      updated: false,
      duplicate: true,
      channel: 'clientes',
      conversation_id: convId,
    })
    expect(upsertMock).not.toHaveBeenCalled()
  })
})
