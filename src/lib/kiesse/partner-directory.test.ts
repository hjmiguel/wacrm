import { describe, expect, it } from 'vitest'
import { parsePartnerDirectoryEvent } from './partner-directory'

const active = { schema_version: 1, mbanji_user_id: 7, revision: 1,
  name: 'Parceiro Piloto', phone_e164: '+244900000001',
  email: 'pilot@example.invalid', approval_status: 'active' }
const parse = (v: unknown) => parsePartnerDirectoryEvent(JSON.stringify(v))

describe('commercial directory (not authentication)', () => {
  it('accepts a commercially approved partner without phone verification', () => {
    expect(parse(active)).toEqual(active)
    expect(parse({ ...active, phone_e164: null, email: null })).not.toBeNull()
  })
  it('accepts inactive and revoked snapshots', () => {
    expect(parse({ ...active, approval_status: 'inactive' })).not.toBeNull()
    expect(parse({ ...active, approval_status: 'revoked', revision: 2 })).not.toBeNull()
  })
  it('rejects authentication fields and secrets', () => {
    for (const key of ['verified_at','verified_phone_e164','permissions','password','token','account_id']) {
      expect(parse({ ...active, [key]: 'forbidden' })).toBeNull()
    }
  })
  it('rejects malformed versions, missing fields and ids', () => {
    for (const revision of [0, -1, 0.5, '3', 9007199254740992])
      expect(parse({ ...active, revision })).toBeNull()
    const { email: _email, ...missing } = active
    expect(parse(missing)).toBeNull()
    expect(parse({ ...active, mbanji_user_id: 0 })).toBeNull()
    expect(parse({ ...active, schema_version: 2 })).toBeNull()
  })
  it('rejects invalid contact fields, unknown status and malformed JSON', () => {
    expect(parse({ ...active, phone_e164: '112 666 888' })).toBeNull()
    expect(parse({ ...active, email: 'invalid' })).toBeNull()
    expect(parse({ ...active, name: ' ' })).toBeNull()
    expect(parse({ ...active, approval_status: 'verified' })).toBeNull()
    expect(parsePartnerDirectoryEvent('{')).toBeNull()
    expect(parsePartnerDirectoryEvent(Uint8Array.of(0xff))).toBeNull()
  })
})
