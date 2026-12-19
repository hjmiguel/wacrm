import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { checkRateLimit, rateLimitResponse } from '@/lib/rate-limit'
import { mirrorConfig } from '@/lib/kiesse/native-mirror'
import { supabaseAdmin } from '@/lib/ai/admin-client'
import { decisionEnabled, commandKiesseDecision } from '@/lib/kiesse/business-decision'

const headers = { 'Cache-Control': 'no-store' }
const reply = (data: Record<string, unknown>, status = 200) => NextResponse.json(data, { status, headers })
const record = (v: unknown): Record<string, unknown> | null => v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : null

async function scope() {
  const { supabase, accountId, userId } = await requireRole('admin')
  const phoneNumberId = process.env.KIESSE_CRM_BUSINESS_PARTNER_PHONE_NUMBER_ID ?? ''
  const phone = process.env.KIESSE_CRM_BUSINESS_PILOT_PHONE ?? ''
  const s = { accountId, userId, phoneNumberId, phone }
  const mirror = mirrorConfig()
  if (!mirror || mirror.accountId !== accountId || !mirror.phoneNumberIds.includes(phoneNumberId) || !decisionEnabled(s)) return null
  const { data: profile, error } = await supabase.from('kiesse_agent_profiles').select('phone').eq('account_id', accountId).eq('profile_key', 'parceiros').eq('mode', 'test').maybeSingle()
  if (error || !profile) return null
  const { data: channel, error: channelError } = await supabaseAdmin().from('kiesse_mirror_accounts').select('channel_label,enabled').eq('account_id', accountId).eq('phone_number_id', phoneNumberId).maybeSingle()
  if (channelError || !channel?.enabled || channel.channel_label.toLowerCase() !== 'parceiros ' + profile.phone.slice(-3)) return null
  return s
}

export async function GET() {
  try { return reply({ enabled: !!(await scope()) }) } catch (err) { return toErrorResponse(err) }
}
export async function POST(request: Request) {
  try {
    if (request.headers.get('origin') !== 'https://crm.mbanji.ao') return reply({ state: 'not_allowed' }, 403)
    const s = await scope()
    if (!s) return reply({ state: 'disabled' }, 503)
    const limit = checkRateLimit('kiesse-decision:' + s.accountId, { limit: 5, windowMs: 60_000 })
    if (!limit.success) return rateLimitResponse(limit)
    const body = record(await request.json().catch(() => null))
    if (!body || Object.keys(body).length !== 2) return reply({ state: 'invalid' }, 400)
    const args = record(body.args)
    if (!args || Object.keys(args).length !== 2) return reply({ state: 'invalid' }, 400)
    let result: Record<string, unknown>
    if (body.action === 'prepare' && typeof args.booking_id === 'number' && Number.isSafeInteger(args.booking_id) && args.booking_id > 0 && (args.decision === 'confirmar' || args.decision === 'recusar')) {
      result = await commandKiesseDecision(s, { action: 'prepare', args: { booking_id: args.booking_id, decision: args.decision } })
      if (result.state === 'prepared') {
        const row = record(result.reserva)
        if (typeof result.ticket !== 'string' || result.ticket.length > 5000 || !row || row.booking_id !== args.booking_id || result.expires_in !== 180) return reply({ state: 'unavailable' })
        const lines = ['servico','inicio','fim','pessoas','total','estado'].map(k => typeof row[k] === 'string' || typeof row[k] === 'number' ? String(row[k]).slice(0,200) : '—')
        return reply({ state: 'prepared', ticket: result.ticket, booking_id: args.booking_id, decision: args.decision, expires_in: 180, lines })
      }
    } else if (body.action === 'execute' && typeof args.ticket === 'string' && args.ticket.length > 0 && args.ticket.length <= 5000 && args.confirmed === true) {
      result = await commandKiesseDecision(s, { action: 'execute', args: { ticket: args.ticket, confirmed: true } })
      if (result.state === 'decided' && typeof result.booking_id === 'number' && ['approved','rejected'].includes(String(result.decision))) return reply({ state: 'decided', booking_id: result.booking_id, decision: result.decision })
    } else return reply({ state: 'invalid' }, 400)
    const allowed = ['disabled','authentication_required','not_eligible','already_consumed','invalid_ticket','confirmation_required','uncertain','unavailable']
    return reply({ state: allowed.includes(String(result.state)) ? result.state : 'unavailable' })
  } catch (err) { return toErrorResponse(err) }
}
