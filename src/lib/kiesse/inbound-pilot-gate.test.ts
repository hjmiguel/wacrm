import { describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  evaluateInboundPilotGate,
  isValidPhoneNumberId,
  normalizeGatePhoneDigits,
  normalizePilotAllowlist,
} from './inbound-pilot-gate'

interface MockRow {
  gate?: Record<string, unknown> | null
  gateError?: { message: string; code?: string } | null
  identity?: Record<string, unknown> | null
  identityError?: { message: string } | null
}

function mockDb(spec: MockRow) {
  const queries: Array<{ table: string; filters: Record<string, unknown> }> = []
  const db = {
    from(table: string) {
      const filters: Record<string, unknown> = {}
      const chain = {
        select() {
          return chain
        },
        eq(col: string, val: unknown) {
          filters[col] = val
          return chain
        },
        is(col: string, val: unknown) {
          filters[col] = val
          return chain
        },
        async maybeSingle() {
          queries.push({ table, filters })
          if (table === 'kiesse_inbound_pilot_gates') {
            return { data: spec.gate ?? null, error: spec.gateError ?? null }
          }
          if (table === 'kiesse_partner_identities') {
            return { data: spec.identity ?? null, error: spec.identityError ?? null }
          }
          return { data: null, error: null }
        },
      }
      return chain
    },
  } as unknown as SupabaseClient
  return { db, queries }
}

describe('inbound-pilot-gate helpers', () => {
  it('normalizes AO 9-digit and E.164 phone numbers', () => {
    expect(normalizeGatePhoneDigits('946229416')).toBe('244946229416')
    expect(normalizeGatePhoneDigits('+244 946 229 416')).toBe('244946229416')
    expect(normalizePilotAllowlist(['+244 946 229 416', '946229416', 'bad'])).toEqual([
      '244946229416',
    ])
    expect(isValidPhoneNumberId('1421467607726047')).toBe(true)
    expect(isValidPhoneNumberId('abc')).toBe(false)
  })
})

describe('evaluateInboundPilotGate', () => {
  it('is inert when no gate row exists (e.g. Clients 501)', async () => {
    const { db } = mockDb({ gate: null })
    const res = await evaluateInboundPilotGate(db, {
      accountId: 'acc-1',
      phoneNumberId: '1257422020797773',
      senderPhone: '+244923000111',
    })
    expect(res).toEqual({ allowed: true, reason: 'gate_disabled', mode: 'disabled' })
  })

  it('is inert when gate exists but enabled=false', async () => {
    const { db } = mockDb({
      gate: {
        account_id: 'acc-1',
        phone_number_id: '1421467607726047',
        enabled: false,
        require_verified_partner: true,
        pilot_allowlist: ['244946229416'],
      },
    })
    const res = await evaluateInboundPilotGate(db, {
      accountId: 'acc-1',
      phoneNumberId: '1421467607726047',
      senderPhone: '+244923000111',
    })
    expect(res).toEqual({ allowed: true, reason: 'gate_disabled', mode: 'disabled' })
  })

  it('stays inert when migration table does not exist yet (42P01)', async () => {
    const { db } = mockDb({ gateError: { message: 'relation does not exist', code: '42P01' } })
    const res = await evaluateInboundPilotGate(db, {
      accountId: 'acc-1',
      phoneNumberId: '1421467607726047',
      senderPhone: '+244923000111',
    })
    expect(res).toEqual({ allowed: true, reason: 'gate_disabled', mode: 'disabled' })
  })

  it('allows verified pilot partner on 050 when gate is enabled', async () => {
    const { db, queries } = mockDb({
      gate: {
        account_id: 'acc-1',
        phone_number_id: '1421467607726047',
        enabled: true,
        require_verified_partner: true,
        pilot_allowlist: ['244946229416'],
      },
      identity: { id: 'id-1', approval_status: 'active', revoked_at: null },
    })
    const res = await evaluateInboundPilotGate(db, {
      accountId: 'acc-1',
      phoneNumberId: '1421467607726047',
      senderPhone: '946229416',
    })
    expect(res).toEqual({
      allowed: true,
      reason: 'pilot_and_verified_allowed',
      mode: 'enforced',
    })
    expect(queries[1]?.table).toBe('kiesse_partner_identities')
    expect(queries[1]?.filters.verified_phone_e164).toBe('+244946229416')
  })

  it('blocks sender outside pilot_allowlist on 050', async () => {
    const { db } = mockDb({
      gate: {
        account_id: 'acc-1',
        phone_number_id: '1421467607726047',
        enabled: true,
        require_verified_partner: true,
        pilot_allowlist: ['244946229416'],
      },
      identity: { id: 'id-2', approval_status: 'active', revoked_at: null },
    })
    const res = await evaluateInboundPilotGate(db, {
      accountId: 'acc-1',
      phoneNumberId: '1421467607726047',
      senderPhone: '+244923000111',
    })
    expect(res).toEqual({
      allowed: false,
      reason: 'blocked_not_in_pilot_allowlist',
      mode: 'enforced',
    })
  })

  it('blocks unverified partner (no active row in kiesse_partner_identities) even when allowlist is empty', async () => {
    const { db } = mockDb({
      gate: {
        account_id: 'acc-1',
        phone_number_id: '1421467607726047',
        enabled: true,
        require_verified_partner: true,
        pilot_allowlist: [],
      },
      identity: null,
    })
    const res = await evaluateInboundPilotGate(db, {
      accountId: 'acc-1',
      phoneNumberId: '1421467607726047',
      senderPhone: '+244923000111',
    })
    expect(res).toEqual({
      allowed: false,
      reason: 'blocked_unverified_partner',
      mode: 'enforced',
    })
  })

  it('fails closed on DB error when gate lookup errors', async () => {
    const { db } = mockDb({ gateError: { message: 'connection reset', code: '08006' } })
    const res = await evaluateInboundPilotGate(db, {
      accountId: 'acc-1',
      phoneNumberId: '1421467607726047',
      senderPhone: '+244946229416',
    })
    expect(res).toEqual({
      allowed: false,
      reason: 'blocked_gate_lookup_error',
      mode: 'enforced',
    })
  })
})
