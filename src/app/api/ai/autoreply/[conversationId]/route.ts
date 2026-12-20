import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit'
import { getT } from '@/lib/i18n/translate'
import { randomUUID } from 'node:crypto'
import { getMirrorHandoffChannels, isKiesseChannel, syncHandoffToMbanji } from '@/lib/kiesse/handoff'
import { supabaseAdmin } from '@/lib/flows/admin-client'

const t = getT('Api')

type Params = { params: Promise<{ conversationId: string }> }

/**
 * GET /api/ai/autoreply/[conversationId]  (viewer+)
 * Returns the current AI pause / human handoff state for one conversation.
 */
export async function GET(_request: Request, { params }: Params) {
  try {
    const { supabase, accountId } = await requireRole('viewer')
    const { conversationId } = await params

    const { data: conv, error } = await supabase
      .from('conversations')
      .select(
        'id, ai_autoreply_disabled, assigned_agent_id, ai_handoff_summary, human_handoff_at, human_handoff_by, human_handoff_reason',
      )
      .eq('id', conversationId)
      .eq('account_id', accountId)
      .maybeSingle()

    if (error) {
      console.error('[ai/autoreply] GET lookup error:', error)
      return NextResponse.json(
        { error: t('common.failedToLoadConversation') },
        { status: 500 },
      )
    }
    if (!conv) {
      return NextResponse.json(
        { error: t('common.conversationNotFound') },
        { status: 404 },
      )
    }

    const admin = supabaseAdmin()
    const scope = await getMirrorHandoffChannels(admin, accountId)
    if (scope.mirrored) {
      const { data: states, error: stateError } = await admin
        .from('kiesse_channel_handoffs')
        .select('channel, paused, sync_status, confirmed_at')
        .eq('conversation_id', conversationId)
      if (stateError) throw new Error('handoff_state_unavailable')
      return NextResponse.json({
        conversation_id: conv.id,
        mirrored: true,
        channels: scope.channels.map(channel => ({
          channel,
          paused: states?.find(row => row.channel === channel && row.sync_status === 'confirmed')?.paused ?? null,
          sync_status: states?.find(row => row.channel === channel)?.sync_status ?? 'unknown',
        })),
      })
    }

    return NextResponse.json({
      conversation_id: conv.id,
      paused: Boolean(conv.ai_autoreply_disabled),
      assigned_agent_id: conv.assigned_agent_id ?? null,
      ai_handoff_summary: conv.ai_handoff_summary ?? null,
      human_handoff_at: conv.human_handoff_at ?? null,
      human_handoff_by: conv.human_handoff_by ?? null,
      human_handoff_reason: conv.human_handoff_reason ?? null,
    })
  } catch (err) {
    return toErrorResponse(err)
  }
}

/**
 * POST /api/ai/autoreply/[conversationId]  (agent+)
 *
 * Toggle the AI auto-reply bot for one conversation from the inbox — the
 * "Take over" / "Resume AI" banner, plus best-effort HMAC sync to mbanji.ao.
 */
export async function POST(request: Request, { params }: Params) {
  try {
    const { supabase, accountId, userId } = await requireRole('agent')

    const limit = checkRateLimit(`ai-takeover:${userId}`, RATE_LIMITS.send)
    if (!limit.success) return rateLimitResponse(limit)

    const { conversationId } = await params
    const body = await request.json().catch(() => null)
    if (!body || typeof body.paused !== 'boolean') {
      return NextResponse.json(
        { error: t('ai.pausedRequired') },
        { status: 400 },
      )
    }
    const paused = body.paused as boolean
    const assignToMe = body.assign_to_me === true
    const reason =
      typeof body.reason === 'string' && body.reason.trim().length > 0
        ? body.reason.trim().slice(0, 120)
        : paused
          ? 'manual_takeover'
          : 'manual_resume'

    const { data: conv, error: convErr } = await supabase
      .from('conversations')
      .select('id, contact_id')
      .eq('id', conversationId)
      .eq('account_id', accountId)
      .maybeSingle()
    if (convErr) {
      console.error('[ai/autoreply] conversation lookup error:', convErr)
      return NextResponse.json(
        { error: t('common.failedToLoadConversation') },
        { status: 500 },
      )
    }
    if (!conv) {
      return NextResponse.json({ error: t('common.conversationNotFound') }, { status: 404 })
    }

    const admin = supabaseAdmin()
    const scope = await getMirrorHandoffChannels(admin, accountId)
    if (scope.mirrored) {
      const channel = body.channel
      if (!isKiesseChannel(channel) || !scope.channels.includes(channel)) {
        return NextResponse.json({ error: 'Seleccione um canal Kiesse válido.' }, { status: 400 })
      }
      const { data: contact, error: contactError } = await supabase
        .from('contacts').select('phone').eq('id', conv.contact_id)
        .eq('account_id', accountId).maybeSingle()
      if (contactError || !contact?.phone) {
        return NextResponse.json({ error: 'Contacto inválido.' }, { status: 409 })
      }
      const pilot = process.env.KIESSE_HANDOFF_PILOT_PHONE?.replace(/\D+/g, '')
      if (!pilot || contact.phone.replace(/\D+/g, '') !== pilot) {
        return NextResponse.json({ error: 'Atendimento por canal restrito ao piloto.' }, { status: 403 })
      }
      const operationId = randomUUID()
      const { data: claimed, error: claimError } = await admin.rpc('claim_kiesse_channel_handoff', {
        p_conversation_id: conversationId, p_channel: channel,
        p_operation_id: operationId, p_user_id: userId,
      })
      if (claimError || !claimed) {
        return NextResponse.json({ error: 'Sincronização indisponível ou já em curso.' }, { status: 409 })
      }
      const sync = await syncHandoffToMbanji({
        phone: contact.phone, paused, reason, conversationId, channel,
      })
      const { data: committed, error: commitError } = await admin.from('kiesse_channel_handoffs')
        .update(sync.synced
          ? { paused, sync_status: 'confirmed', confirmed_at: new Date().toISOString() }
          : { sync_status: 'uncertain' })
        .eq('conversation_id', conversationId).eq('channel', channel)
        .eq('operation_id', operationId).select('channel').maybeSingle()
      if (commitError || !committed || !sync.synced) {
        return NextResponse.json({
          error: 'Estado na Mbanji não confirmado. Não assuma nem retome a conversa sem verificar.',
          channel, mbanji_sync: sync,
        }, { status: 503 })
      }
      // Keep CRM's local auto-reply disabled: only Mbanji owns the native sender.
      return NextResponse.json({ success: true, mirrored: true, channel, paused, mbanji_sync: sync })
    }

    const update: Record<string, unknown> = { ai_autoreply_disabled: paused }

    if (paused) {
      update.human_handoff_at = new Date().toISOString()
      update.human_handoff_by = userId
      update.human_handoff_reason = reason
      if (assignToMe) update.assigned_agent_id = userId
    } else {
      update.assigned_agent_id = null
      update.ai_reply_count = 0
      update.ai_handoff_summary = null
      update.human_handoff_at = null
      update.human_handoff_by = null
      update.human_handoff_reason = null
    }

    const { error: upErr } = await supabase
      .from('conversations')
      .update(update)
      .eq('id', conversationId)
      .eq('account_id', accountId)
    if (upErr) {
      console.error('[ai/autoreply] update error:', upErr)
      return NextResponse.json(
        { error: t('ai.updateConversationFailed') },
        { status: 500 },
      )
    }

    return NextResponse.json({ success: true, paused })
  } catch (err) {
    return toErrorResponse(err)
  }
}
