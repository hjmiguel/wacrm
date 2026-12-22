import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit'
import { supabaseAdmin } from '@/lib/ai/admin-client'
import {
  isValidPhoneNumberId,
  normalizePilotAllowlist,
} from '@/lib/kiesse/inbound-pilot-gate'

const COLUMNS =
  'id, account_id, phone_number_id, channel_label, enabled, require_verified_partner, pilot_allowlist, updated_by, updated_at'

export async function GET() {
  try {
    const { supabase, accountId } = await requireRole('agent')
    const { data, error } = await supabase
      .from('kiesse_inbound_pilot_gates')
      .select(COLUMNS)
      .eq('account_id', accountId)
      .order('phone_number_id')

    if (error) {
      return NextResponse.json(
        { error: 'Configuração de filtro piloto indisponível' },
        { status: 503 },
      )
    }
    return NextResponse.json(
      { gates: data ?? [] },
      { headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (err) {
    return toErrorResponse(err)
  }
}

export async function PATCH(request: Request) {
  try {
    const { accountId, userId } = await requireRole('admin')
    const limit = checkRateLimit(`kiesse-pilot-gates:${userId}`, RATE_LIMITS.adminAction)
    if (!limit.success) return rateLimitResponse(limit)

    const body = await request.json().catch(() => null)
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Payload inválido' }, { status: 400 })
    }

    const rawPhoneNumberId = typeof body.phone_number_id === 'string' ? body.phone_number_id.trim() : ''
    if (!isValidPhoneNumberId(rawPhoneNumberId)) {
      return NextResponse.json({ error: 'phone_number_id inválido' }, { status: 400 })
    }

    if (typeof body.enabled !== 'boolean') {
      return NextResponse.json({ error: 'enabled tem de ser booleano' }, { status: 400 })
    }

    const requireVerifiedPartner =
      typeof body.require_verified_partner === 'boolean'
        ? body.require_verified_partner
        : true

    const channelLabel =
      typeof body.channel_label === 'string'
        ? body.channel_label.trim().slice(0, 80)
        : ''

    if (body.pilot_allowlist !== undefined && !Array.isArray(body.pilot_allowlist)) {
      return NextResponse.json({ error: 'pilot_allowlist tem de ser uma lista' }, { status: 400 })
    }
    const pilotAllowlist = normalizePilotAllowlist(body.pilot_allowlist ?? [])
    if (pilotAllowlist.length > 200) {
      return NextResponse.json({ error: 'pilot_allowlist excede o limite de 200 números' }, { status: 400 })
    }

    const adminDb = supabaseAdmin()
    const { data: previous } = await adminDb
      .from('kiesse_inbound_pilot_gates')
      .select(COLUMNS)
      .eq('account_id', accountId)
      .eq('phone_number_id', rawPhoneNumberId)
      .maybeSingle()

    const now = new Date().toISOString()
    const { data: updated, error: upsertError } = await adminDb
      .from('kiesse_inbound_pilot_gates')
      .upsert(
        {
          account_id: accountId,
          phone_number_id: rawPhoneNumberId,
          channel_label: channelLabel || previous?.channel_label || '',
          enabled: body.enabled,
          require_verified_partner: requireVerifiedPartner,
          pilot_allowlist: pilotAllowlist,
          updated_by: userId,
          updated_at: now,
        },
        { onConflict: 'account_id,phone_number_id' },
      )
      .select(COLUMNS)
      .single()

    if (upsertError || !updated) {
      return NextResponse.json(
        { error: 'Não foi possível guardar o filtro piloto' },
        { status: 503 },
      )
    }

    await adminDb.from('kiesse_inbound_pilot_gate_audit').insert({
      account_id: accountId,
      phone_number_id: rawPhoneNumberId,
      actor_user_id: userId,
      previous_state: previous ?? null,
      new_state: updated,
    })

    return NextResponse.json({ gate: updated })
  } catch (err) {
    return toErrorResponse(err)
  }
}
