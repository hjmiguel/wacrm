import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/ai/admin-client'
import { MAX_BODY, mirrorConfig, verifyMirrorSignature } from '@/lib/kiesse/native-mirror'
import { parsePartnerDirectoryEvent } from '@/lib/kiesse/partner-directory'

export const runtime = 'nodejs'

export async function GET(request: Request) {
  try {
    const { accountId } = await requireRole('agent')
    const url = new URL(request.url)
    const rawAfter = url.searchParams.get('after') ?? '0'
    if (!/^\d{1,10}$/.test(rawAfter) || Number(rawAfter) > 2147483647)
      return Response.json({ error: 'invalid_cursor' }, { status: 400 })
    const after = Number(rawAfter)
    const { data, error } = await supabaseAdmin().from('kiesse_partner_directory')
      .select('mbanji_user_id,contact_id,revision,name,phone_e164,email,approval_status,synced_at')
      .eq('account_id', accountId).gt('mbanji_user_id', after)
      .order('mbanji_user_id').limit(100)
    if (error) return Response.json({ error: 'directory_unavailable' }, { status: 503 })
    const items = data ?? []
    return Response.json({ items, next_after: items.length === 100 ? items[99].mbanji_user_id : null,
      read_only: true, source: 'mbanji', commercial_only: true })
  } catch (error) { return toErrorResponse(error) }
}

export async function POST(request: Request) {
  const config = mirrorConfig()
  // Independent flag: this does not enable P3, agents or WhatsApp sending.
  if (!config || process.env.KIESSE_PARTNER_DIRECTORY_ENABLED !== 'true')
    return Response.json({ error: 'not_found' }, { status: 404 })
  const ts = request.headers.get('x-kiesse-timestamp') ?? ''
  const sig = request.headers.get('x-kiesse-signature') ?? ''
  if (!/^\d{10}$/.test(ts) || !/^[a-f0-9]{64}$/i.test(sig))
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
  } catch { return Response.json({ error: 'invalid_body' }, { status: 400 }) }
  finally { reader.releaseLock() }

  const raw = Buffer.concat(chunks, size)
  if (!verifyMirrorSignature(raw, ts, sig, config.secret))
    return Response.json({ error: 'unauthorized' }, { status: 401 })
  const event = parsePartnerDirectoryEvent(raw)
  if (!event) return Response.json({ error: 'invalid_event' }, { status: 422 })
  // This branch is pilot-only. Broad partner imports require a separately reviewed release.
  const pilotId = process.env.KIESSE_PARTNER_DIRECTORY_PILOT_ID
  if (!pilotId || !/^[1-9][0-9]{0,9}$/.test(pilotId) || String(event.mbanji_user_id) !== pilotId)
    return Response.json({ error: 'outside_pilot' }, { status: 403 })

  try {
    const { data, error } = await supabaseAdmin().rpc('sync_kiesse_partner_directory', {
      p_account_id: config.accountId, p_mbanji_user_id: event.mbanji_user_id,
      p_revision: event.revision, p_name: event.name, p_phone_e164: event.phone_e164,
      p_email: event.email, p_approval_status: event.approval_status,
    })
    if (error || !data) return Response.json({ error: 'directory_unavailable' }, { status: 503 })
    if (['revision_conflict', 'phone_conflict', 'contact_conflict'].includes(data.result))
      return Response.json(data, { status: 409 })
    return Response.json(data)
  } catch { return Response.json({ error: 'directory_unavailable' }, { status: 503 }) }
}
