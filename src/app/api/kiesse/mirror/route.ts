import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/ai/admin-client'
import { MAX_BODY, mirrorConfig, parseMirrorEvent, verifyMirrorSignature } from '@/lib/kiesse/native-mirror'
import { buildAuthenticatedInboxUrl } from '@/lib/kiesse/commercial-handoff'

export const runtime = 'nodejs'

export async function POST(request: Request) {
  const config = mirrorConfig()
  if (!config) return Response.json({ error: 'not_found' }, { status: 404 })
  const timestamp = request.headers.get('x-kiesse-timestamp') ?? ''
  const signature = request.headers.get('x-kiesse-signature') ?? ''
  if (!/^\d{10}$/.test(timestamp) || !/^[a-f0-9]{64}$/i.test(signature))
    return Response.json({ error: 'unauthorized' }, { status: 401 })

  const reader = request.body?.getReader()
  if (!reader) return Response.json({ error: 'invalid_body' }, { status: 400 })
  const chunks: Uint8Array[] = []
  let size = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > MAX_BODY) {
        await reader.cancel()
        return Response.json({ error: 'too_large' }, { status: 413 })
      }
      chunks.push(value)
    }
  } catch {
    return Response.json({ error: 'invalid_body' }, { status: 400 })
  } finally {
    reader.releaseLock()
  }

  const raw = Buffer.concat(chunks, size)
  if (!verifyMirrorSignature(raw, timestamp, signature, config.secret))
    return Response.json({ error: 'unauthorized' }, { status: 401 })
  const event = parseMirrorEvent(raw, config.phoneNumberIds)
  if (!event) return Response.json({ error: 'invalid_event' }, { status: 422 })

  // The only side effect is the transaction below. Never call an AI,
  // outbound API, automation engine, or Meta webhook from this route.
  try {
    if (event.event_type === 'commercial_handoff') {
      const { data, error } = await supabaseAdmin().rpc('record_kiesse_commercial_handoff', {
        p_account_id: config.accountId,
        p_operation_id: event.operation_id,
        p_contact_phone: event.contact_phone,
        p_channel: event.channel,
        p_reason: event.reason,
        p_booking_ref: event.booking_ref,
        p_target_phone: event.target_phone,
        p_notification_status: event.notification_status,
        p_occurred_at: event.occurred_at,
      })
      if (error || !data) return Response.json({ error: 'mirror_unavailable' }, { status: 503 })
      const payload = typeof data === 'object' && data !== null ? data as Record<string, unknown> : {}
      const convId = typeof payload.conversation_id === 'string' ? payload.conversation_id : null
      return Response.json({
        ...payload,
        inbox_url: buildAuthenticatedInboxUrl(convId),
      })
    }

    if (event.event_type === 'quote_event') {
      const { data, error } = await supabaseAdmin().rpc('mirror_kiesse_quote_event', {
        p_account_id: config.accountId,
        p_phone_number_id: event.phone_number_id,
        p_schema_version: event.schema_version,
        p_action: event.action,
        p_quote_id: event.quote_id,
        p_booking_id: event.booking_id,
        p_category: event.category,
        p_object_id: event.object_id,
        p_channel: event.channel,
        p_contact_phone_hash: event.contact_phone_hash,
        p_occurred_at: event.occurred_at,
      })
      if (error || !data) return Response.json({ error: 'mirror_unavailable' }, { status: 503 })
      return Response.json(data)
    }

    if (event.event_type === 'status') {
      const { data, error } = await supabaseAdmin().rpc('mirror_kiesse_status', {
        p_account_id: config.accountId,
        p_phone_number_id: event.phone_number_id,
        p_wamid: event.wamid,
        p_status: event.status,
      })
      if (error || !data) return Response.json({ error: 'mirror_unavailable' }, { status: 503 })
      return Response.json(data)
    }

    const { data, error } = await supabaseAdmin().rpc('mirror_kiesse_event', {
      p_account_id: config.accountId,
      p_phone_number_id: event.phone_number_id,
      p_wamid: event.wamid,
      p_contact_phone: event.contact_phone,
      p_direction: event.direction,
      p_body: event.text,
      p_created_at: event.created_at,
      p_ai_generated: event.ai_generated,
    })
    if (error || !data) return Response.json({ error: 'mirror_unavailable' }, { status: 503 })
    return Response.json(data)
  } catch {
    return Response.json({ error: 'mirror_unavailable' }, { status: 503 })
  }
}

/** Account-scoped, read-only diagnostic. Never sends or changes routing. */
export async function GET() {
  try {
    const { accountId } = await requireRole('viewer')
    const admin = supabaseAdmin()
    const { data: rows, error } = await admin.from('kiesse_mirror_accounts')
      .select('phone_number_id, channel_label, enabled').eq('account_id', accountId)
      .order('channel_label')
    if (error) return Response.json({ error: 'Diagnóstico indisponível' }, { status: 503 })
    const config = mirrorConfig()
    const configured = config?.accountId === accountId
    const headers = { 'Cache-Control': 'no-store' }
    if (!rows?.length && !configured) return Response.json({ mode: 'direct', channels: [] }, { headers })
    const { data: profiles, error: profileError } = await admin.from('kiesse_agent_profiles')
      .select('profile_key, display_name, phone, mode').eq('account_id', accountId)
    if (profileError) return Response.json({ error: 'Diagnóstico indisponível' }, { status: 503 })
    const channels = await Promise.all((rows ?? []).map(async (row) => {
      const { count, error: receiptError } = await admin.from('kiesse_mirror_receipts')
        .select('wamid', { count: 'exact', head: true })
        .eq('account_id', accountId).eq('phone_number_id', row.phone_number_id)
      if (receiptError) throw new Error('receipt count unavailable')
      // Existing channel labels carry the last three digits of the service phone.
      // Only show an association if exactly one profile matches both label and suffix.
      const matches = (profiles ?? []).filter(p =>
        row.channel_label.toLowerCase() === p.profile_key + ' ' + p.phone.slice(-3))
      const profile = matches.length === 1 ? matches[0] : null
      return {
        phone_number_id: row.phone_number_id,
        label: row.channel_label,
        phone: profile?.phone ?? null,
        agent: profile?.display_name ?? null,
        profile_mode: profile?.mode ?? null,
        enabled: row.enabled,
        routing_ready: Boolean(configured && config?.phoneNumberIds.includes(row.phone_number_id)),
        receipts: count ?? 0,
      }
    }))
    return Response.json({ mode: 'mirror', channels }, { headers })
  } catch (err) {
    return toErrorResponse(err)
  }
}
