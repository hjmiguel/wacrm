import type { SupabaseClient } from '@supabase/supabase-js'

export interface InboundPilotGateRow {
  account_id: string
  phone_number_id: string
  channel_label?: string | null
  enabled: boolean
  require_verified_partner: boolean
  pilot_allowlist: string[] | null
}

export interface InboundPilotGateDecision {
  allowed: boolean
  reason:
    | 'gate_disabled'
    | 'pilot_and_verified_allowed'
    | 'pilot_allowlist_allowed'
    | 'verified_partner_allowed'
    | 'blocked_missing_sender_phone'
    | 'blocked_not_in_pilot_allowlist'
    | 'blocked_unverified_partner'
    | 'blocked_gate_lookup_error'
  mode: 'disabled' | 'enforced'
}

/** Normalize any phone string ("+244 946...", "946...") to E.164 digits (AO 9-digit -> 244...). */
export function normalizeGatePhoneDigits(raw: string): string {
  const digits = raw.replace(/\D+/g, '')
  if (digits.length === 9 && digits.startsWith('9')) {
    return '244' + digits
  }
  return digits
}

/** Normalize an array of allowlist entries, dropping invalid strings and deduplicating. */
export function normalizePilotAllowlist(entries: unknown): string[] {
  if (!Array.isArray(entries)) return []
  const out = new Set<string>()
  for (const item of entries) {
    if (typeof item !== 'string') continue
    const norm = normalizeGatePhoneDigits(item)
    if (norm.length >= 8 && norm.length <= 15) {
      out.add(norm)
    }
  }
  return [...out]
}

export function isValidPhoneNumberId(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9]{6,32}$/.test(value.trim())
}

/**
 * Evaluate whether an inbound WhatsApp message on (accountId, phoneNumberId)
 * is allowed to trigger automated Flows, Automations, and AI auto-reply.
 *
 * Contract (Configuração Primeiro):
 * - Inert by default: if no gate row exists for (accountId, phoneNumberId) OR
 *   enabled === false, returns { allowed: true, reason: 'gate_disabled', mode: 'disabled' }.
 * - When enabled === true:
 *   - Fail-closed on missing sender phone or DB lookup error.
 *   - If pilot_allowlist is non-empty, sender MUST match pilot_allowlist.
 *   - If require_verified_partner is true, sender MUST ALSO have an active,
 *     non-revoked row in kiesse_partner_identities for this account.
 */
export async function evaluateInboundPilotGate(
  db: SupabaseClient,
  args: {
    accountId: string
    phoneNumberId?: string | null
    senderPhone?: string | null
  },
): Promise<InboundPilotGateDecision> {
  const phoneNumberId = (args.phoneNumberId ?? '').trim()
  if (!phoneNumberId) {
    return { allowed: true, reason: 'gate_disabled', mode: 'disabled' }
  }

  let gate: InboundPilotGateRow | null = null
  try {
    const { data, error } = await db
      .from('kiesse_inbound_pilot_gates')
      .select(
        'account_id, phone_number_id, channel_label, enabled, require_verified_partner, pilot_allowlist',
      )
      .eq('account_id', args.accountId)
      .eq('phone_number_id', phoneNumberId)
      .maybeSingle()

    if (error) {
      // If the table has not been migrated yet (42P01 / PGRST205), stay inert
      // so existing deployments without migration 084 are never disrupted.
      const code = (error as { code?: string }).code ?? ''
      if (code === '42P01' || code === 'PGRST205') {
        return { allowed: true, reason: 'gate_disabled', mode: 'disabled' }
      }
      console.error('[kiesse pilot gate] failed to load gate row:', error.message)
      return { allowed: false, reason: 'blocked_gate_lookup_error', mode: 'enforced' }
    }
    gate = (data as InboundPilotGateRow | null) ?? null
  } catch (err) {
    console.error('[kiesse pilot gate] unexpected gate lookup error:', err)
    return { allowed: false, reason: 'blocked_gate_lookup_error', mode: 'enforced' }
  }

  if (!gate || !gate.enabled) {
    return { allowed: true, reason: 'gate_disabled', mode: 'disabled' }
  }

  const senderDigits = normalizeGatePhoneDigits(args.senderPhone ?? '')
  if (senderDigits.length < 8 || senderDigits.length > 15) {
    return { allowed: false, reason: 'blocked_missing_sender_phone', mode: 'enforced' }
  }

  const allowlist = normalizePilotAllowlist(gate.pilot_allowlist ?? [])
  const hasAllowlist = allowlist.length > 0
  if (hasAllowlist && !allowlist.includes(senderDigits)) {
    return { allowed: false, reason: 'blocked_not_in_pilot_allowlist', mode: 'enforced' }
  }

  if (gate.require_verified_partner) {
    try {
      const e164 = '+' + senderDigits
      const { data: identity, error: idErr } = await db
        .from('kiesse_partner_identities')
        .select('id, approval_status, revoked_at')
        .eq('account_id', args.accountId)
        .eq('verified_phone_e164', e164)
        .eq('approval_status', 'active')
        .is('revoked_at', null)
        .maybeSingle()

      if (idErr) {
        console.error('[kiesse pilot gate] partner identity lookup failed:', idErr.message)
        return { allowed: false, reason: 'blocked_gate_lookup_error', mode: 'enforced' }
      }
      if (!identity) {
        return { allowed: false, reason: 'blocked_unverified_partner', mode: 'enforced' }
      }
      return {
        allowed: true,
        reason: hasAllowlist ? 'pilot_and_verified_allowed' : 'verified_partner_allowed',
        mode: 'enforced',
      }
    } catch (err) {
      console.error('[kiesse pilot gate] unexpected partner identity error:', err)
      return { allowed: false, reason: 'blocked_gate_lookup_error', mode: 'enforced' }
    }
  }

  return { allowed: true, reason: 'pilot_allowlist_allowed', mode: 'enforced' }
}
