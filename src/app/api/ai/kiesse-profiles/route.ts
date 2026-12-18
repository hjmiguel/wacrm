import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit'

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
