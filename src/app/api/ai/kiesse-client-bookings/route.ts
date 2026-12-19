import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { checkRateLimit, rateLimitResponse } from '@/lib/rate-limit'
import { mirrorConfig } from '@/lib/kiesse/native-mirror'
import { supabaseAdmin } from '@/lib/ai/admin-client'
import {
  clientBookingEnabled,
  commandClientBooking,
  parseClientCommand,
  syncClientBookingPipeline,
  type ClientBookingScope,
} from '@/lib/kiesse/client-booking'

const headers = { 'Cache-Control': 'no-store' }
const reply = (data: Record<string, unknown>, status = 200) =>
  NextResponse.json(data, { status, headers })

async function scope(): Promise<ClientBookingScope | null> {
  const { supabase, accountId, userId } = await requireRole('admin')
  const phoneNumberId = process.env.KIESSE_CRM_CLIENT_BOOKING_PHONE_NUMBER_ID ?? ''
  const phone = process.env.KIESSE_CRM_CLIENT_BOOKING_PILOT_PHONE ?? ''
  const s: ClientBookingScope = { accountId, actorId: userId, phoneNumberId, phone }
  const mirror = mirrorConfig()
  if (
    !mirror ||
    mirror.accountId !== accountId ||
    !mirror.phoneNumberIds.includes(phoneNumberId) ||
    !clientBookingEnabled(s)
  ) {
    return null
  }
  const { data: profile, error } = await supabase
    .from('kiesse_agent_profiles')
    .select('phone')
    .eq('account_id', accountId)
    .eq('profile_key', 'clientes')
    .eq('mode', 'test')
    .maybeSingle()
  if (error || !profile || profile.phone.replace(/\D/g, '') !== '244976098501') return null

  const { data: channel, error: channelError } = await supabaseAdmin()
    .from('kiesse_mirror_accounts')
    .select('channel_label,enabled')
    .eq('account_id', accountId)
    .eq('phone_number_id', phoneNumberId)
    .maybeSingle()
  if (channelError || !channel?.enabled || channel.channel_label.toLowerCase() !== 'clientes 501') {
    return null
  }
  return s
}

export async function GET() {
  try {
    return reply({
      enabled: !!(await scope()),
      mode: 'pilot',
      payment_owner: 'mbanji',
      pipeline_sync_enabled: process.env.KIESSE_BOOKING_SYNC_ENABLED === 'true',
    })
  } catch (err) {
    return toErrorResponse(err)
  }
}

export async function POST(request: Request) {
  try {
    if (request.headers.get('origin') !== 'https://crm.mbanji.ao') {
      return reply({ state: 'not_allowed' }, 403)
    }
    const s = await scope()
    if (!s) return reply({ state: 'disabled' }, 503)

    const limit = checkRateLimit('kiesse-client-booking:' + s.accountId, {
      limit: 5,
      windowMs: 60_000,
    })
    if (!limit.success) return rateLimitResponse(limit)

    const raw = await request.text()
    if (raw.length > 8192) return reply({ state: 'invalid' }, 400)

    let parsed: unknown
    try {
      parsed = JSON.parse(raw)
    } catch {
      return reply({ state: 'invalid' }, 400)
    }

    const cmd = parseClientCommand(parsed)
    if (!cmd) return reply({ state: 'invalid' }, 400)

    const result = await commandClientBooking(s, cmd)
    if (result.state === 'created' || result.state === 'found') {
      const pipelineSync = await syncClientBookingPipeline(s, result)
      return reply({ ...result, pipeline_sync: pipelineSync })
    }
    return reply(result)
  } catch (err) {
    return toErrorResponse(err)
  }
}
