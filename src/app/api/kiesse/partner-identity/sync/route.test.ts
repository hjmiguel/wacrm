import { createHmac } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mockMaybeSingle = vi.fn()
const mockSingle = vi.fn()
const mockOrder = vi.fn()
const mockFrom = vi.fn()
const mockRequireRole = vi.fn()

vi.mock('@/lib/ai/admin-client', () => ({
  supabaseAdmin: () => ({ from: mockFrom }),
}))

vi.mock('@/lib/auth/account', () => ({
  requireRole: (...args: unknown[]) => mockRequireRole(...args),
  toErrorResponse: (err: unknown) => Response.json({ error: String(err) }, { status: 500 }),
}))

import { DELETE, GET, PATCH, POST, PUT } from './route'

const SECRET = 'test-only-mirror-secret-32-chars-minimum'
const ACCOUNT_ID = 'd5ea2390-0fae-415a-a4d8-91800593b0a2'

function sign(body: string, ts?: number) {
  const timestamp = String(ts ?? Math.floor(Date.now() / 1000))
  const signature = createHmac('sha256', SECRET)
    .update('kiesse-native-mirror-v1.' + timestamp + '.')
    .update(Buffer.from(body, 'utf8'))
    .digest('hex')
  return { timestamp, signature }
}

const pilotPayload = {
  mbanji_user_id: 7,
  name: 'Parceiro Piloto',
  verified_phone_e164: '+244900000001',
  approval_status: 'active',
  permissions: ['partner_portal', 'bookings_read', 'bookings_decide', 'listings_read'],
  verified_at: '2026-12-21T04:08:30Z',
  revoked_at: null,
  revoked_reason: null,
}

describe('/api/kiesse/partner-identity/sync', () => {
  const originalEnv = { ...process.env }

  beforeEach(() => {
    vi.clearAllMocks()
    process.env.KIESSE_MIRROR_ENABLED = 'true'
    process.env.KIESSE_MIRROR_SECRET = SECRET
    process.env.KIESSE_MIRROR_ACCOUNT_ID = ACCOUNT_ID
    process.env.KIESSE_MIRROR_PHONE_NUMBER_IDS = '999999999999999'
    mockRequireRole.mockResolvedValue({ accountId: ACCOUNT_ID, role: 'agent' })
  })

  afterEach(() => {
    process.env = { ...originalEnv }
  })

  it('rejects PUT/PATCH/DELETE as read_only_mirror (405)', async () => {
    expect((await PUT()).status).toBe(405)
    expect((await PATCH()).status).toBe(405)
    expect((await DELETE()).status).toBe(405)
  })

  it('rejects POST with invalid HMAC signature (401)', async () => {
    const body = JSON.stringify(pilotPayload)
    const req = new Request('https://crm.mbanji.ao/api/kiesse/partner-identity/sync', {
      method: 'POST',
      headers: {
        'x-kiesse-timestamp': String(Math.floor(Date.now() / 1000)),
        'x-kiesse-signature': '0'.repeat(64),
      },
      body,
    })
    const res = await POST(req)
    expect(res.status).toBe(401)
  })

  it('rejects POST with forbidden sensitive field (422)', async () => {
    const body = JSON.stringify({ ...pilotPayload, iban: 'AO06000000000000000000000' })
    const { timestamp, signature } = sign(body)
    const req = new Request('https://crm.mbanji.ao/api/kiesse/partner-identity/sync', {
      method: 'POST',
      headers: { 'x-kiesse-timestamp': timestamp, 'x-kiesse-signature': signature },
      body,
    })
    const res = await POST(req)
    expect(res.status).toBe(422)
    expect(await res.json()).toEqual({ error: 'disallowed_field:iban' })
  })

  it('rejects phone conflict with another active partner (409)', async () => {
    mockFrom.mockReturnValueOnce({
      select: () => ({
        eq: () => ({
          eq: () => ({
            eq: () => ({
              is: () => ({
                neq: () => ({
                  maybeSingle: mockMaybeSingle.mockResolvedValueOnce({ data: { mbanji_user_id: 99 }, error: null }),
                }),
              }),
            }),
          }),
        }),
      }),
    })
    const body = JSON.stringify(pilotPayload)
    const { timestamp, signature } = sign(body)
    const req = new Request('https://crm.mbanji.ao/api/kiesse/partner-identity/sync', {
      method: 'POST',
      headers: { 'x-kiesse-timestamp': timestamp, 'x-kiesse-signature': signature },
      body,
    })
    const res = await POST(req)
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({ error: 'phone_conflict' })
  })

  it('upserts pilot identity idempotently and links existing CRM contact (200)', async () => {
    mockFrom
      .mockReturnValueOnce({
        select: () => ({
          eq: () => ({
            eq: () => ({
              eq: () => ({
                is: () => ({
                  neq: () => ({
                    maybeSingle: mockMaybeSingle.mockResolvedValueOnce({ data: null, error: null }),
                  }),
                }),
              }),
            }),
          }),
        }),
      })
      .mockReturnValueOnce({
        select: () => ({
          eq: () => ({
            eq: () => ({
              maybeSingle: mockMaybeSingle.mockResolvedValueOnce({
                data: { id: '12e6af61-de6b-4644-97c5-a019a84206a4' },
                error: null,
              }),
            }),
          }),
        }),
      })
      .mockReturnValueOnce({
        upsert: () => ({
          select: () => ({
            single: mockSingle.mockResolvedValueOnce({
              data: {
                id: 'uuid-1',
                contact_id: '12e6af61-de6b-4644-97c5-a019a84206a4',
                ...pilotPayload,
                source: 'mbanji',
                read_only: true,
              },
              error: null,
            }),
          }),
        }),
      })

    const body = JSON.stringify(pilotPayload)
    const { timestamp, signature } = sign(body)
    const req = new Request('https://crm.mbanji.ao/api/kiesse/partner-identity/sync', {
      method: 'POST',
      headers: { 'x-kiesse-timestamp': timestamp, 'x-kiesse-signature': signature },
      body,
    })
    const res = await POST(req)
    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.synced).toBe(true)
    expect(json.read_only).toBe(true)
    expect(json.identity.mbanji_user_id).toBe(7)
    expect(json.identity.contact_id).toBe('12e6af61-de6b-4644-97c5-a019a84206a4')
  })

  it('returns read-only list on GET', async () => {
    mockFrom.mockReturnValueOnce({
      select: () => ({
        eq: () => ({
          order: mockOrder.mockResolvedValueOnce({ data: [{ mbanji_user_id: 7, read_only: true }], error: null }),
        }),
      }),
    })
    const res = await GET()
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ items: [{ mbanji_user_id: 7, read_only: true }], read_only: true })
  })
})
