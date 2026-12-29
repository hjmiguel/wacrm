import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/ai/admin-client'
import { MAX_BODY, mirrorConfig, parseMirrorEvent, verifyMirrorSignature } from '@/lib/kiesse/native-mirror'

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
    if (event.event_type === 'handoff_state') {
      const admin = supabaseAdmin()
      let targetConversationId: string | null = null

      if (event.conversation_id) {
        const { data: conv, error: convErr } = await admin
          .from('conversations')
          .select('id')
          .eq('id', event.conversation_id)
          .eq('account_id', config.accountId)
          .maybeSingle()
        if (convErr) return Response.json({ error: 'mirror_unavailable' }, { status: 503 })
        targetConversationId = conv?.id ?? null
      }

      if (!targetConversationId) {
        const phoneVariants = [event.contact_phone, event.contact_phone.replace(/^\+/, '')]
        const { data: contacts, error: contactErr } = await admin
          .from('contacts')
          .select('id')
          .eq('account_id', config.accountId)
          .in('phone', phoneVariants)
          .limit(5)
        if (contactErr) return Response.json({ error: 'mirror_unavailable' }, { status: 503 })
        const contactIds = (contacts ?? []).map((c: { id: string }) => c.id)
        if (contactIds.length > 0) {
          const { data: conv, error: convErr } = await admin
            .from('conversations')
            .select('id')
            .eq('account_id', config.accountId)
            .in('contact_id', contactIds)
            .order('updated_at', { ascending: false })
            .limit(1)
            .maybeSingle()
          if (convErr) return Response.json({ error: 'mirror_unavailable' }, { status: 503 })
          targetConversationId = conv?.id ?? null
        }
      }

      if (!targetConversationId) {
        return Response.json({ updated: false, duplicate: false, reason: 'conversation_not_found' })
      }

      const { data: existing, error: existingErr } = await admin
        .from('kiesse_channel_handoffs')
        .select('confirmed_at, operation_id')
        .eq('conversation_id', targetConversationId)
        .eq('channel', event.channel)
        .maybeSingle()
      if (existingErr) return Response.json({ error: 'mirror_unavailable' }, { status: 503 })

      if (existing?.operation_id === event.operation_id) {
        return Response.json({ updated: false, duplicate: true, channel: event.channel, conversation_id: targetConversationId })
      }
      if (existing?.confirmed_at && Date.parse(existing.confirmed_at) > Date.parse(event.occurred_at)) {
        return Response.json({ updated: false, duplicate: true, channel: event.channel, conversation_id: targetConversationId })
      }

      const { error: upsertErr } = await admin
        .from('kiesse_channel_handoffs')
        .upsert(
          {
            conversation_id: targetConversationId,
            channel: event.channel,
            paused: event.paused,
            operation_id: event.operation_id,
            sync_status: 'confirmed',
            requested_at: event.occurred_at,
            confirmed_at: event.occurred_at,
          },
          { onConflict: 'conversation_id,channel' }
        )
      if (upsertErr) return Response.json({ error: 'mirror_unavailable' }, { status: 503 })

      return Response.json({
        updated: true,
        channel: event.channel,
        paused: event.paused,
        conversation_id: targetConversationId,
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

    if (event.event_type === 'status' && event.agent_reply_id) {
      const { data, error } = await supabaseAdmin().rpc('apply_kiesse_agent_reply_status', {
        p_account_id: config.accountId,
        p_operation_id: event.agent_reply_id,
        p_phone_number_id: event.phone_number_id,
        p_wamid: event.wamid,
        p_status: event.status,
        p_error_code: event.error_code ?? null,
        p_error_title: event.error_title ?? null,
        p_error_details: event.error_details ?? null,
      })
      if (error || !data) return Response.json({ error: 'mirror_unavailable' }, { status: 503 })
      return Response.json(data)
    }

    if (event.event_type === 'message' && event.agent_reply_id) {
      const { data, error } = await supabaseAdmin().rpc('record_kiesse_agent_reply', {
        p_account_id: config.accountId,
        p_operation_id: event.agent_reply_id,
        p_phone_number_id: event.phone_number_id,
        p_wamid: event.wamid,
      })
      if (error || !data) return Response.json({ error: 'mirror_unavailable' }, { status: 503 })
      if (data.found) return Response.json(data)
      // Unknown operation: keep the ordinary mirror behaviour.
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
