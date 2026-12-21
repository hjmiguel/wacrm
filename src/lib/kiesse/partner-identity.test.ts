import { describe, expect, it } from 'vitest'
import { parsePartnerIdentitySyncPayload } from './partner-identity'

const validBase = {
  mbanji_user_id: 7,
  name: 'Parceiro Piloto',
  verified_phone_e164: '+244900000001',
  approval_status: 'active',
  permissions: ['partner_portal', 'bookings_read', 'bookings_decide', 'listings_read'],
  verified_at: '2026-12-21T04:08:30Z',
  revoked_at: null,
  revoked_reason: null,
}

describe('parsePartnerIdentitySyncPayload', () => {
  it('accepts a valid active verified partner payload', () => {
    const res = parsePartnerIdentitySyncPayload(JSON.stringify(validBase))
    expect(res.ok).toBe(true)
    if (res.ok) {
      expect(res.data.mbanji_user_id).toBe(7)
      expect(res.data.approval_status).toBe('active')
      expect(res.data.permissions).toEqual(['partner_portal', 'bookings_read', 'bookings_decide', 'listings_read'])
      expect(res.data.revoked_at).toBeNull()
    }
  })

  it('rejects forbidden sensitive fields (password, iban, bank_details, token)', () => {
    for (const field of ['password', 'password_hash', 'iban', 'bank_details', 'token', 'otp']) {
      const res = parsePartnerIdentitySyncPayload(JSON.stringify({ ...validBase, [field]: 'secret' }))
      expect(res.ok).toBe(false)
      if (!res.ok) expect(res.error).toBe(`disallowed_field:${field}`)
    }
  })

  it('rejects administrative or unknown permissions', () => {
    for (const perm of ['admin', 'administrator', 'superadmin', '*']) {
      const res = parsePartnerIdentitySyncPayload(
        JSON.stringify({ ...validBase, permissions: ['partner_portal', perm] })
      )
      expect(res.ok).toBe(false)
      if (!res.ok) expect(res.error).toBe(`disallowed_permission:${perm}`)
    }
  })

  it('requires verified_at when active (prevents auto-filled unverified phones)', () => {
    const res = parsePartnerIdentitySyncPayload(JSON.stringify({ ...validBase, verified_at: null }))
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error).toBe('missing_verified_at')
  })

  it('handles revocation cleanly and clears permissions when revoked', () => {
    const res = parsePartnerIdentitySyncPayload(
      JSON.stringify({
        ...validBase,
        approval_status: 'revoked',
        revoked_at: '2026-12-21T06:00:00Z',
        revoked_reason: 'phone_changed',
      })
    )
    expect(res.ok).toBe(true)
    if (res.ok) {
      expect(res.data.approval_status).toBe('revoked')
      expect(res.data.permissions).toEqual([])
      expect(res.data.revoked_reason).toBe('phone_changed')
    }
  })

  it('rejects revoked status without revoked_at', () => {
    const res = parsePartnerIdentitySyncPayload(
      JSON.stringify({ ...validBase, approval_status: 'revoked', revoked_at: null })
    )
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error).toBe('missing_revoked_at')
  })
})
