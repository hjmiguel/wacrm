import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/ai/admin-client'
import { MAX_BODY, mirrorConfig, verifyMirrorSignature } from '@/lib/kiesse/native-mirror'
import { parsePartnerIdentitySyncPayload } from '@/lib/kiesse/partner-identity'

export const runtime = 'nodejs'

export async function GET() {
  try {
    const auth = await requireRole('agent')
    const admin = supabaseAdmin()
    const { data, error } = await admin
      .from('kiesse_partner_identities')
      .select(
        'id, contact_id, mbanji_user_id, name, verified_phone_e164, approval_status, permissions, source, read_only, verified_at, synced_at, revoked_at, revoked_reason'
      )
      .eq('account_id', auth.accountId)
      .order('mbanji_user_id', { ascending: true })
    if (error) {
      return Response.json({ error: 'mirror_unavailable' }, { status: 503 })
    }
    return Response.json({ items: data ?? [], read_only: true })
  } catch (err) {
    return toErrorResponse(err)
  }
}

export async function POST(request: Request) {
  const config = mirrorConfig()
  if (!config) return Response.json({ error: 'not_found' }, { status: 404 })

  const timestamp = request.headers.get('x-kiesse-timestamp') ?? ''
  const signature = request.headers.get('x-kiesse-signature') ?? ''
  if (!/^\d{10}$/.test(timestamp) || !/^[a-f0-9]{64}$/i.test(signature)) {
    return Response.json({ error: 'unauthorized' }, { status: 401 })
  }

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
  if (!verifyMirrorSignature(raw, timestamp, signature, config.secret)) {
    return Response.json({ error: 'unauthorized' }, { status: 401 })
  }

  const parsed = parsePartnerIdentitySyncPayload(raw)
  if (!parsed.ok) {
    return Response.json({ error: parsed.error }, { status: 422 })
  }

  const payload = parsed.data
  const admin = supabaseAdmin()

  try {
    // Fail-closed deduplication check: reject if another active partner already holds this verified phone
    if (payload.approval_status === 'active') {
      const { data: conflict, error: conflictErr } = await admin
        .from('kiesse_partner_identities')
        .select('mbanji_user_id')
        .eq('account_id', config.accountId)
        .eq('verified_phone_e164', payload.verified_phone_e164)
        .eq('approval_status', 'active')
        .is('revoked_at', null)
        .neq('mbanji_user_id', payload.mbanji_user_id)
        .maybeSingle()

      if (conflictErr) {
        return Response.json({ error: 'mirror_unavailable' }, { status: 503 })
      }
      if (conflict) {
        return Response.json({ error: 'phone_conflict' }, { status: 409 })
      }
    }

    // Link to existing CRM contact by normalized phone without creating independent accounts
    const phoneNormalized = payload.verified_phone_e164.replace(/^\+/, '')
    const { data: contactRow } = await admin
      .from('contacts')
      .select('id')
      .eq('account_id', config.accountId)
      .eq('phone_normalized', phoneNormalized)
      .maybeSingle()

    const nowIso = new Date().toISOString()
    const upsertRow = {
      account_id: config.accountId,
      contact_id: contactRow?.id ?? null,
      mbanji_user_id: payload.mbanji_user_id,
      name: payload.name,
      verified_phone_e164: payload.verified_phone_e164,
      approval_status: payload.approval_status,
      permissions: payload.permissions,
      source: 'mbanji' as const,
      read_only: true as const,
      verified_at: payload.verified_at,
      synced_at: nowIso,
      revoked_at: payload.revoked_at,
      revoked_reason: payload.revoked_reason,
      updated_at: nowIso,
    }

    const { data: saved, error: upsertErr } = await admin
      .from('kiesse_partner_identities')
      .upsert(upsertRow, { onConflict: 'account_id,mbanji_user_id' })
      .select(
        'id, contact_id, mbanji_user_id, name, verified_phone_e164, approval_status, permissions, source, read_only, verified_at, synced_at, revoked_at, revoked_reason'
      )
      .single()

    if (upsertErr) {
      if (upsertErr.code === '23505') {
        return Response.json({ error: 'phone_conflict' }, { status: 409 })
      }
      return Response.json({ error: 'mirror_unavailable' }, { status: 503 })
    }

    return Response.json({ synced: true, read_only: true, identity: saved })
  } catch {
    return Response.json({ error: 'mirror_unavailable' }, { status: 503 })
  }
}

export async function PUT() {
  return Response.json({ error: 'read_only_mirror' }, { status: 405 })
}

export async function PATCH() {
  return Response.json({ error: 'read_only_mirror' }, { status: 405 })
}

export async function DELETE() {
  return Response.json({ error: 'read_only_mirror' }, { status: 405 })
}
