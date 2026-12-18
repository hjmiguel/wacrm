import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit'

import { mirrorConfig } from '@/lib/kiesse/native-mirror'
import { readKiesseBusiness } from '@/lib/kiesse/business-read'
import { supabaseAdmin } from '@/lib/ai/admin-client'

const COLUMNS = 'profile_key, display_name, phone, instructions, mode'

// Records are provisioned for the intended tenant; RLS enforces membership
// and the account filter is always derived from the authenticated session.
export async function GET() {
  try {
    const { supabase, accountId } = await requireRole('agent')
    const { data, error } = await supabase.from('kiesse_agent_profiles')
      .select(COLUMNS).eq('account_id', accountId).eq('mode', 'test').order('profile_key')
    if (error) return NextResponse.json({ error: 'Configuração indisponível' }, { status: 503 })
    return NextResponse.json({ profiles: data ?? [] }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    return toErrorResponse(err)
  }
}

export async function PATCH(request: Request) {
  try {
    const { supabase, accountId, userId } = await requireRole('admin')
    const limit = checkRateLimit(`kiesse-profiles:${userId}`, RATE_LIMITS.adminAction)
    if (!limit.success) return rateLimitResponse(limit)
    const body = await request.json().catch(() => null)
    const key = body?.profile_key
    const instructions = typeof body?.instructions === 'string' ? body.instructions.trim() : ''
    if ((key !== 'clientes' && key !== 'parceiros') || !instructions || instructions.length > 12000) {
      return NextResponse.json({ error: 'Perfil ou instruções inválidos' }, { status: 400 })
    }
    // Only instructions may change; account, identity, phone and test mode
    // are immutable via this route and by column-level database grants.
    const { data, error } = await supabase.from('kiesse_agent_profiles')
      .update({ instructions }).eq('account_id', accountId).eq('profile_key', key).eq('mode', 'test')
      .select(COLUMNS).maybeSingle()
    if (error) return NextResponse.json({ error: 'Não foi possível guardar' }, { status: 503 })
    if (!data) return NextResponse.json({ error: 'Perfil não encontrado' }, { status: 404 })
    return NextResponse.json({ profile: data })
  } catch (err) {
    return toErrorResponse(err)
  }
}

// Explicit admin diagnostic only. No incoming message, no model call, no sender.
export async function POST() {
  try {
    const { supabase, accountId } = await requireRole('admin')
    const limit = checkRateLimit(`kiesse-business-pilot:${accountId}`, { limit: 5, windowMs: 60_000 })
    if (!limit.success) return rateLimitResponse(limit)
    const headers = { 'Cache-Control': 'no-store' }
    const result = (state: string, authenticated: boolean | null = null) =>
      NextResponse.json({ state, authenticated, whatsapp: 'disabled' }, { headers })
    const mirror = mirrorConfig()
    // A configured business credential alone may not authorize another tenant.
    if (!mirror || mirror.accountId !== accountId) return result('not_allowed')
    if (process.env.KIESSE_CRM_BUSINESS_ENABLED !== 'true') return result('disabled')
    const phoneNumberId = process.env.KIESSE_CRM_BUSINESS_PARTNER_PHONE_NUMBER_ID ?? ''
    const phone = process.env.KIESSE_CRM_BUSINESS_PILOT_PHONE ?? ''
    if (!mirror.phoneNumberIds.includes(phoneNumberId)) return result('not_allowed')
    const { data: profile, error: profileError } = await supabase.from('kiesse_agent_profiles')
      .select('phone').eq('account_id', accountId).eq('profile_key', 'parceiros').eq('mode', 'test').maybeSingle()
    if (profileError || !profile) return result('not_allowed')
    const { data: channel, error: channelError } = await supabaseAdmin().from('kiesse_mirror_accounts')
      .select('channel_label, enabled').eq('account_id', accountId).eq('phone_number_id', phoneNumberId).maybeSingle()
    if (channelError || !channel?.enabled || channel.channel_label.toLowerCase() !== 'parceiros ' + profile.phone.slice(-3))
      return result('not_allowed')
    const health = await readKiesseBusiness({ phoneNumberId, phone, operation: 'health', args: {} })
    if (!health.ok) return result(health.reason)
    if (health.result.mode !== 'read_only') return result('unavailable')
    const auth = await readKiesseBusiness({ phoneNumberId, phone, operation: 'partner.auth_status', args: {} })
    if (!auth.ok) return result(auth.reason)
    if (typeof auth.result.autenticado !== 'boolean') return result('unavailable')
    return result('connected', auth.result.autenticado)
  } catch (err) {
    return toErrorResponse(err)
  }
}
