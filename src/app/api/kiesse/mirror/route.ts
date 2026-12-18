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
