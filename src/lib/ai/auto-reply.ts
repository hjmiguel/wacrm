import { supabaseAdmin } from './admin-client'
import { loadAiConfig } from './config'
import { buildConversationContext } from './context'
import { retrieveKnowledge } from './knowledge'
import { generateReply } from './generate'
import { buildSystemPrompt } from './defaults'
import { buildHandoffSummary } from './handoff'
import { logAiUsage } from './usage'
import { latestUserMessage } from './query'
import {
  engineSendText,
  engineSendInteractiveButtons,
  engineSendInteractiveList,
  loadAccountMetaCredentials,
} from '@/lib/flows/meta-send'
import { sendTypingIndicator } from '@/lib/whatsapp/meta-api'
import { checkRateLimit, RATE_LIMITS } from '@/lib/rate-limit'
import {
  callKiesseBrain,
  loadKiesseBridgeConfig,
  type KiesseBridgeConfig,
} from './kiesse-bridge'
import { evaluateInboundPilotGate } from '@/lib/kiesse/inbound-pilot-gate'

interface DispatchArgs {
  /** Tenancy key — drives config, contact, and whatsapp_config lookups. */
  accountId: string
  conversationId: string
  contactId: string
  /** The account's WhatsApp config owner, used for the outbound send's
   *  audit columns (mirrors how the flow runner passes it through). */
  configOwnerUserId: string
  /** Meta's wamid of the customer message we're replying to. When set,
   *  a typing indicator (which also marks it read) is shown while the
   *  reply is generated. Optional so older callers keep working. */
  inboundMessageId?: string
  /** Optional inbound Meta phone_number_id for multi-number routing & pilot gate. */
  phoneNumberId?: string
  /** Optional sender phone (digits or E.164) for pilot gate checks. */
  senderPhone?: string
  /**
   * Set only for a tap on a reply button / list row (Meta type
   * 'interactive'): the tapped option id. Taps are forwarded to the
   * Kiesse brain only on a channel configured as a verified-partner
   * pilot gate; on every other channel they keep being ignored.
   */
  interactiveReplyId?: string | null
  /** Visible title of the tapped option (the text the native 050 worker uses). */
  interactiveReplyText?: string | null
  /**
   * Set for a quick-reply tap on a TEMPLATE (Meta type 'button').
   * The native 050 worker treats it as plain text, so it is forwarded
   * without an interactive id, and only on a verified-partner channel.
   */
  templateButtonTap?: boolean
}

/**
 * AI auto-reply for a freshly-arrived inbound message.
 *
 * Invoked from the WhatsApp webhook's `after()` block, only when no
 * deterministic flow consumed the message (flows win). Mirrors the flow
 * runner's contract: it owns its try/catch and NEVER throws — a failing
 * or slow LLM call must not affect the webhook's 200 to Meta.
 *
 * Eligibility gates (any → silent no-op):
 *   - AI off / auto-reply disabled for the account
 *   - a human agent is assigned (they own the thread)
 *   - auto-reply was disabled for this conversation (prior handoff)
 *   - the per-conversation reply cap is reached
 *   - there's nothing to reply to
 *
 * The 24h WhatsApp session window is inherently open here — we're
 * reacting to a customer message that just landed — so no separate
 * window check is needed.
 */
export async function dispatchInboundToAiReply(
  args: DispatchArgs,
): Promise<void> {
  const {
    accountId,
    conversationId,
    contactId,
    configOwnerUserId,
    inboundMessageId,
  } = args

  try {
    const db = supabaseAdmin()

    // Configurable per-channel inbound pilot / verified-partner gate.
    // Inert by default (returns allowed=true when no enabled gate exists).
    if (args.phoneNumberId) {
      let gateSenderPhone = args.senderPhone ?? ''
      if (!gateSenderPhone) {
        const { data: gateContact } = await db
          .from('contacts')
          .select('phone')
          .eq('id', contactId)
          .maybeSingle()
        gateSenderPhone = typeof gateContact?.phone === 'string' ? gateContact.phone : ''
      }
      const gate = await evaluateInboundPilotGate(db, {
        accountId,
        phoneNumberId: args.phoneNumberId,
        senderPhone: gateSenderPhone,
      })
      if (!gate.allowed) {
        console.info(
          `[kiesse pilot gate] suppressed AI auto-reply on phone_number_id=${args.phoneNumberId} reason=${gate.reason}`,
        )
        return
      }
    }

    // Kiesse brain bridge: inert unless KIESSE_BRAIN_* env is set, and then
    // only for the allowlisted phone_number_id(s). Everything else falls
    // through to the normal BYO-provider path below.
    const tap = Boolean(args.interactiveReplyId) || args.templateButtonTap === true
    if (tap && !(await isVerifiedPartnerChannel(db, args.accountId, args.phoneNumberId))) {
      // Same as before: taps never trigger the AI auto-reply outside the
      // Partners channel.
      return
    }

    const bridge = loadKiesseBridgeConfig()
    if (bridge && (await dispatchViaKiesse(db, bridge, args))) return
    if (tap) return // taps are only answered by the Kiesse partner brain

    const config = await loadAiConfig(db, accountId)
    if (!config || !config.autoReplyEnabled) return

    // Deterministic, user-configured responders win over the LLM — the
    // caller already excludes messages a Flow consumed. Message-level
    // automations (`new_message_received` / `keyword_match`) are
    // dispatched independently for this same inbound and may send their
    // own reply, so if the account has any active one we stand down to
    // avoid double-texting the customer. (Relationship triggers like
    // `first_inbound_message` don't count — they're not per-message
    // auto-responders.)
    const { data: autoResponders } = await db
      .from('automations')
      .select('id')
      .eq('account_id', accountId)
      .eq('is_active', true)
      .in('trigger_type', ['new_message_received', 'keyword_match'])
      .limit(1)
    if (autoResponders && autoResponders.length > 0) return

    const { data: conv, error: convErr } = await db
      .from('conversations')
      .select('assigned_agent_id, ai_autoreply_disabled, ai_reply_count')
      .eq('id', conversationId)
      .maybeSingle()
    if (convErr || !conv) return
    if (conv.assigned_agent_id) return // a human owns this thread
    if (conv.ai_autoreply_disabled) return // handed off / turned off here
    // Cheap early-out; the authoritative cap check is the atomic claim
    // below (this read can race a concurrent inbound).
    if (conv.ai_reply_count >= config.autoReplyMaxPerConversation) return

    const messages = await buildConversationContext(db, conversationId)
    if (messages.length === 0) return

    // Account-wide throttle on the shared BYO key. The per-conversation
    // cap bounds one thread; this bounds a burst across many threads (a
    // marketing blast landing 200 replies at once) so we never run the
    // owner's key past the provider's rate limit. Over the limit → skip
    // the auto-reply; the inbound still sits in the inbox for a human.
    const acctLimit = checkRateLimit(
      `ai-autoreply:${accountId}`,
      RATE_LIMITS.aiAutoReplyAccount,
    )
    if (!acctLimit.success) {
      console.warn(
        `[ai auto-reply] account ${accountId} hit the per-account rate limit — skipping this inbound.`,
      )
      return
    }

    // Every gate has passed — we're committed to attempting a reply, so
    // show the customer "typing…" (and mark their message read) while the
    // retrieval + LLM round trips run. Meta clears the indicator after
    // 25 s or when our reply lands, whichever is first, so there's
    // nothing to undo on the handoff / no-text path. Strictly
    // best-effort: a failed indicator must never cost us the reply.
    if (inboundMessageId) {
      await showTypingIndicator(db, accountId, inboundMessageId)
    }

    // Ground the reply in the account's knowledge base (best-effort).
    const knowledge = await retrieveKnowledge(
      db,
      accountId,
      config,
      latestUserMessage(messages),
    )

    const systemPrompt = buildSystemPrompt({
      userPrompt: config.systemPrompt,
      mode: 'auto_reply',
      knowledge,
    })

    const { text, handoff, usage } = await generateReply({
      config,
      systemPrompt,
      messages,
    })

    // Record token spend on the account's BYO key. Fire-and-forget so it
    // never adds latency to the customer-facing send: `logAiUsage`
    // swallows its own errors, so the floating promise can't reject.
    // Logged regardless of handoff — the provider call happened either
    // way.
    void logAiUsage(db, {
      accountId,
      conversationId,
      mode: 'auto_reply',
      provider: config.provider,
      model: config.model,
      usage,
    })

    if (handoff || !text) {
      // The model can't (or shouldn't) answer — stop auto-replying on
      // this thread and hand it to a human. We (a) pause the bot here
      // (sticky until re-enabled), (b) route the conversation to the
      // configured handoff agent — null leaves it in the shared queue —
      // and (c) leave a short internal note so whoever picks it up has
      // context. Assigning fires the `on_conversation_assigned` trigger,
      // which notifies the agent.
      const summary = buildHandoffSummary({
        messages,
        replyCount: conv.ai_reply_count ?? 0,
      })
      await db
        .from('conversations')
        .update({ ai_autoreply_disabled: true, ai_handoff_summary: summary })
        .eq('id', conversationId)
      // Only set the assignee when a target is configured AND the thread
      // isn't already owned — never stomp an existing human assignment.
      if (config.handoffAgentId) {
        await db
          .from('conversations')
          .update({ assigned_agent_id: config.handoffAgentId })
          .eq('id', conversationId)
          .is('assigned_agent_id', null)
      }
      return
    }

    if (
      inboundMessageId &&
      (await hasNewerInbound(db, conversationId, inboundMessageId))
    ) {
      return
    }

    // Atomically claim a reply slot: the cap check + increment happen in
    // one UPDATE, so concurrent inbounds can never overshoot the cap. If
    // another inbound just took the last slot, `claimed` is false and we
    // skip the send. (We consume a slot slightly before the send lands —
    // fail-safe: under-reply rather than over-reply.)
    const { data: claimed, error: claimErr } = await db.rpc(
      'claim_ai_reply_slot',
      {
        conversation_id: conversationId,
        max_replies: config.autoReplyMaxPerConversation,
      },
    )
    if (claimErr) {
      // A real error here (vs. losing the cap race) is almost always a
      // deploy issue — e.g. `claim_ai_reply_slot` not EXECUTE-able by the
      // service role, or the migration not applied. Log it loudly: a
      // silent return makes "auto-reply never fires" undiagnosable.
      console.error('[ai auto-reply] claim_ai_reply_slot failed:', claimErr)
      return
    }
    if (claimed !== true) return

    await engineSendText({
      accountId,
      userId: configOwnerUserId,
      conversationId,
      contactId,
      text,
      aiGenerated: true,
    })
  } catch (err) {
    console.error('[ai auto-reply] dispatch failed:', err)
  }
}

/**
 * True when (account, phone_number_id) has an ENABLED inbound pilot gate
 * that requires a verified partner — the configuration that marks the
 * Partners channel. Missing table / lookup error → false (fail closed,
 * taps stay ignored as before).
 */
async function isVerifiedPartnerChannel(
  db: ReturnType<typeof supabaseAdmin>,
  accountId: string,
  phoneNumberId?: string,
): Promise<boolean> {
  const id = (phoneNumberId ?? '').trim()
  if (!id) return false
  try {
    const { data, error } = await db
      .from('kiesse_inbound_pilot_gates')
      .select('enabled, require_verified_partner')
      .eq('account_id', accountId)
      .eq('phone_number_id', id)
      .maybeSingle()
    if (error || !data) return false
    return data.enabled === true && data.require_verified_partner === true
  } catch {
    return false
  }
}

/**
 * Auto-reply through the Kiesse brain (see kiesse-bridge.ts). Returns true
 * when this account's WhatsApp number is allowlisted — i.e. the inbound was
 * handled here, whether or not a reply was sent — and false when the normal
 * AI path should run instead.
 *
 * Same contract as the normal path: eligibility gates, never throws past the
 * caller's try/catch. Human takeover reuses the existing fields: a human
 * assignment or `ai_autoreply_disabled` silences Kiesse until "Resume AI".
 * A Kiesse handoff pauses the bot, stores the summary and (when configured)
 * assigns the handoff agent.
 */
async function dispatchViaKiesse(
  db: ReturnType<typeof supabaseAdmin>,
  bridge: KiesseBridgeConfig,
  args: DispatchArgs,
): Promise<boolean> {
  const {
    accountId,
    conversationId,
    contactId,
    configOwnerUserId,
    inboundMessageId,
  } = args

  let waQuery = db
    .from('whatsapp_config')
    .select('phone_number_id')
    .eq('account_id', accountId)
  if (args.phoneNumberId) {
    waQuery = waQuery.eq('phone_number_id', args.phoneNumberId)
  }
  const { data: wa } = await waQuery.maybeSingle()
  if (!wa || !bridge.phoneNumberIds.has(String(wa.phone_number_id))) {
    return false
  }

  const { data: autoResponders } = await db
    .from('automations')
    .select('id')
    .eq('account_id', accountId)
    .eq('is_active', true)
    .in('trigger_type', ['new_message_received', 'keyword_match'])
    .limit(1)
  if (autoResponders && autoResponders.length > 0) return true

  const { data: conv, error: convErr } = await db
    .from('conversations')
    .select('assigned_agent_id, ai_autoreply_disabled, ai_reply_count')
    .eq('id', conversationId)
    .maybeSingle()
  if (convErr || !conv) return true
  if (conv.assigned_agent_id) return true // a human owns this thread
  if (conv.ai_autoreply_disabled) return true // paused / handed off
  if ((conv.ai_reply_count ?? 0) >= bridge.maxReplies) return true

  const tap = Boolean(args.interactiveReplyId) || args.templateButtonTap === true
  const tapText = (args.interactiveReplyText ?? '').trim()
  const messages = await buildConversationContext(db, conversationId)
  // Interactive taps are stored as content_type='interactive', which the
  // text-only context excludes; use the tapped title like the native worker.
  if (messages.length === 0 && !tap) return true

  const acctLimit = checkRateLimit(
    `ai-autoreply:${accountId}`,
    RATE_LIMITS.aiAutoReplyAccount,
  )
  if (!acctLimit.success) {
    console.warn(
      `[kiesse bridge] account ${accountId} hit the per-account rate limit — skipping this inbound.`,
    )
    return true
  }

  const { data: contact } = await db
    .from('contacts')
    .select('phone')
    .eq('id', contactId)
    .maybeSingle()
  const phone = typeof contact?.phone === 'string' ? contact.phone : ''
  if (!phone || !inboundMessageId) return true

  // "typing…" lasts 25 s on Meta's side and Kiesse's tool loop can take
  // longer, so refresh it until the answer is back.
  let typingTimer: ReturnType<typeof setInterval> | undefined
  try {
    const waPhoneNumberId = String(wa.phone_number_id)
    await showTypingIndicator(db, accountId, inboundMessageId, waPhoneNumberId)
    typingTimer = setInterval(() => {
      void showTypingIndicator(db, accountId, inboundMessageId, waPhoneNumberId)
    }, 20_000)

    let result
    try {
      result = await callKiesseBrain({
        config: bridge,
        phone,
        wamid: inboundMessageId,
        text: tap ? tapText : latestUserMessage(messages),
        phoneNumberId: waPhoneNumberId,
        ...(tap && args.interactiveReplyId
          ? { interactiveId: args.interactiveReplyId }
          : {}),
        history: messages.map((m) => ({
          role: m.role === 'user' ? ('user' as const) : ('assistant' as const),
          text: m.content,
        })),
      })
    } catch (err) {
      // Leave the inbound in the inbox for a human; no partial send.
      console.error('[kiesse bridge] brain call failed:', err)
      return true
    }

    if (await hasNewerInbound(db, conversationId, inboundMessageId)) {
      return true
    }

    if (result.handoff.requested) {
      const note = (result.handoff.summary || result.handoff.reason).trim()
      await db
        .from('conversations')
        .update({
          ai_autoreply_disabled: true,
          ai_handoff_summary: `🤖 Kiesse: ${note}`.slice(0, 1500),
        })
        .eq('id', conversationId)
      const aiConfig = await loadAiConfig(db, accountId, {
        requireActive: false,
      }).catch(() => null)
      if (aiConfig?.handoffAgentId) {
        await db
          .from('conversations')
          .update({ assigned_agent_id: aiConfig.handoffAgentId })
          .eq('id', conversationId)
          .is('assigned_agent_id', null)
      }
    }

    const outbound =
      result.outbound && result.outbound.length > 0
        ? result.outbound
        : result.replies.map((text) => ({ type: 'text' as const, text }))
    for (const reply of outbound) {
      const { data: claimed, error: claimErr } = await db.rpc(
        'claim_ai_reply_slot',
        { conversation_id: conversationId, max_replies: bridge.maxReplies },
      )
      if (claimErr) {
        console.error('[kiesse bridge] claim_ai_reply_slot failed:', claimErr)
        break
      }
      if (claimed !== true) break
      const target = {
        accountId,
        userId: configOwnerUserId,
        conversationId,
        contactId,
        phoneNumberId: waPhoneNumberId,
      }
      if (reply.type === 'buttons') {
        await engineSendInteractiveButtons({
          ...target,
          bodyText: reply.text,
          buttons: reply.items.map((i) => ({ id: i.id, title: i.title })),
        })
      } else if (reply.type === 'list') {
        const toRow = (i: { id: string; title: string; description?: string }) => ({
          id: i.id,
          title: i.title,
          ...(i.description ? { description: i.description } : {}),
        })
        // Prefer the multi-section list from mbanji.ao (Partners menu keeps its
        // 4 sections, header and footer); fall back to the single section.
        const sections =
          reply.sections && reply.sections.length > 0
            ? reply.sections.map((sec) => ({
                title: sec.title,
                rows: sec.rows.map(toRow),
              }))
            : [{ title: reply.section, rows: reply.items.map(toRow) }]
        await engineSendInteractiveList({
          ...target,
          bodyText: reply.text,
          buttonLabel: reply.button,
          sections,
          ...(reply.header ? { headerText: reply.header } : {}),
          ...(reply.footer ? { footerText: reply.footer } : {}),
        })
      } else {
        await engineSendText({
          ...target,
          text: reply.text,
          aiGenerated: true,
        })
      }
    }
    return true
  } finally {
    if (typingTimer) clearInterval(typingTimer)
  }
}

async function hasNewerInbound(
  db: ReturnType<typeof supabaseAdmin>,
  conversationId: string,
  inboundMessageId: string,
): Promise<boolean> {
  const { data, error } = await db
    .from('messages')
    .select('message_id')
    .eq('conversation_id', conversationId)
    .eq('sender_type', 'customer')
    .order('created_at', { ascending: false })
    .limit(1)
  if (error || !data || data.length === 0) return false
  return data[0].message_id !== inboundMessageId
}

/**
 * Best-effort "typing…" for the inbound we're about to answer. Swallows
 * every failure (no WhatsApp config, bad token, Meta 4xx) with a warning
 * — the indicator is cosmetic, the reply is not.
 */
async function showTypingIndicator(
  db: ReturnType<typeof supabaseAdmin>,
  accountId: string,
  inboundMessageId: string,
  targetPhoneNumberId?: string,
): Promise<void> {
  try {
    const { phoneNumberId, accessToken } = targetPhoneNumberId
      ? await loadAccountMetaCredentials(db, accountId, targetPhoneNumberId)
      : await loadAccountMetaCredentials(db, accountId)
    await sendTypingIndicator({
      phoneNumberId,
      accessToken,
      messageId: inboundMessageId,
    })
  } catch (err) {
    console.warn('[ai auto-reply] typing indicator failed (continuing):', err)
  }
}
