import crypto from 'node:crypto'

/**
 * Bridge to the Kiesse "brain" (the Laravel AI sales assistant on mbanji.ao).
 *
 * When enabled for a WhatsApp number, the inbound auto-reply asks Kiesse
 * for the answer instead of calling the account's BYO LLM provider. The
 * bridge is INERT unless all three env vars are set:
 *
 *   KIESSE_BRAIN_URL                e.g. https://mbanji.ao/api/kiesse/crm/reply
 *   KIESSE_BRAIN_SECRET             shared HMAC secret (same as Laravel's KIESSE_CRM_BRAIN_SECRET)
 *   KIESSE_BRAIN_PHONE_NUMBER_IDS   comma-separated allowlist of Meta phone_number_ids
 *
 * Optional: KIESSE_BRAIN_TIMEOUT_MS (default 55000), KIESSE_BRAIN_MAX_REPLIES
 * (per-conversation cap, default 20, shared with the "Resume AI" reset).
 *
 * Wire format: POST JSON, headers X-Kiesse-Timestamp (unix seconds) and
 * X-Kiesse-Signature = hex HMAC-SHA256 of "<timestamp>.<raw body>".
 * Kiesse never sends anything to WhatsApp itself; we send what it returns.
 */

export const KIESSE_DEFAULT_TIMEOUT_MS = 55_000
export const KIESSE_DEFAULT_MAX_REPLIES = 20
const MAX_HISTORY = 40

export interface KiesseBridgeConfig {
  url: string
  secret: string
  phoneNumberIds: ReadonlySet<string>
  timeoutMs: number
  maxReplies: number
}

export interface KiesseHistoryItem {
  role: 'user' | 'assistant'
  text: string
}

export interface KiesseInteractiveItem {
  id: string
  title: string
  description?: string
}

/** A reply the CRM must send as WhatsApp reply buttons or a list (Partners 050). */
export type KiesseOutboundReply =
  | { type: 'text'; text: string }
  | { type: 'buttons'; text: string; items: KiesseInteractiveItem[] }
  | {
      type: 'list'
      text: string
      button: string
      section: string
      items: KiesseInteractiveItem[]
      /** Multi-section list prepared by mbanji.ao (Partners menu: 4 sections). */
      sections?: KiesseListSection[]
      header?: string
      footer?: string
    }

export interface KiesseListSection {
  title: string
  rows: KiesseInteractiveItem[]
}

export interface KiesseBrainResult {
  replies: string[]
  /**
   * Ordered replies including interactive ones. Only populated with
   * buttons/list entries when Kiesse marks the answer as the Partners
   * channel (\`channel: 'parceiros'\`); otherwise it mirrors \`replies\`.
   */
  outbound: KiesseOutboundReply[]
  handoff: { requested: boolean; reason: string; summary: string }
  degraded: boolean
}

export class KiesseBridgeError extends Error {
  readonly status: number | null
  constructor(message: string, status: number | null = null) {
    super(message)
    this.name = 'KiesseBridgeError'
    this.status = status
  }
}

/** Parse the bridge env. Returns null (bridge inert) unless url, secret and allowlist are all set. */
export function loadKiesseBridgeConfig(
  env: Record<string, string | undefined> = process.env,
): KiesseBridgeConfig | null {
  const url = env.KIESSE_BRAIN_URL?.trim() ?? ''
  const secret = env.KIESSE_BRAIN_SECRET?.trim() ?? ''
  const ids = (env.KIESSE_BRAIN_PHONE_NUMBER_IDS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => /^\d+$/.test(s))
  if (!url || !secret || ids.length === 0) return null

  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return null
  }
  if (parsed.protocol !== 'https:') return null

  const timeout = Number(env.KIESSE_BRAIN_TIMEOUT_MS)
  const maxReplies = Number(env.KIESSE_BRAIN_MAX_REPLIES)
  return {
    url: parsed.toString(),
    secret,
    phoneNumberIds: new Set(ids),
    timeoutMs:
      Number.isFinite(timeout) && timeout >= 1_000 && timeout <= 58_000
        ? Math.floor(timeout)
        : KIESSE_DEFAULT_TIMEOUT_MS,
    maxReplies:
      Number.isFinite(maxReplies) && maxReplies >= 1 && maxReplies <= 20
        ? Math.floor(maxReplies)
        : KIESSE_DEFAULT_MAX_REPLIES,
  }
}

/** Hex HMAC-SHA256 of `${timestamp}.${rawBody}` — what Laravel's CrmBrainController checks. */
export function signKiesseRequest(
  secret: string,
  timestamp: string,
  rawBody: string,
): string {
  return crypto
    .createHmac('sha256', secret)
    .update(`${timestamp}.${rawBody}`)
    .digest('hex')
}

/** Reduce a stored phone ("+244 946 ...") to the digits Kiesse keys sessions by. */
export function digitsOnly(phone: string): string {
  return phone.replace(/\D+/g, '')
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

/** Validate Kiesse's answer; never trust the shape blindly. */
export function parseKiesseResponse(json: unknown): KiesseBrainResult {
  if (!json || typeof json !== 'object') {
    throw new KiesseBridgeError('Kiesse returned a non-object body')
  }
  const body = json as Record<string, unknown>
  const replies: string[] = []
  const outbound: KiesseOutboundReply[] = []
  // Interactive replies are only honoured for the Partners channel, so the
  // Clients path keeps its previous text-only behaviour.
  const partnerChannel = body.channel === 'parceiros'
  if (Array.isArray(body.replies)) {
    for (const item of body.replies) {
      if (!item || typeof item !== 'object') continue
      const r = item as Record<string, unknown>
      const text = asString(r.text).trim()
      if (r.type === 'text' && text) {
        replies.push(text.slice(0, 4000))
        outbound.push({ type: 'text', text: text.slice(0, 4000) })
        continue
      }
      if (partnerChannel && (r.type === 'buttons' || r.type === 'list')) {
        const structured = parseInteractiveReply(r, r.type)
        if (structured) {
          outbound.push(structured)
          continue
        }
        const fallback = asString(r.fallback_text).trim() || text
        if (fallback) {
          replies.push(fallback.slice(0, 4000))
          outbound.push({ type: 'text', text: fallback.slice(0, 4000) })
        }
      }
    }
  }
  const h =
    body.handoff && typeof body.handoff === 'object'
      ? (body.handoff as Record<string, unknown>)
      : {}
  const requested = h.requested === true
  if (replies.length === 0 && outbound.length === 0 && !requested) {
    throw new KiesseBridgeError('Kiesse returned no reply and no handoff')
  }
  return {
    replies,
    outbound,
    handoff: {
      requested,
      reason: asString(h.reason).slice(0, 500),
      summary: asString(h.summary).slice(0, 1500),
    },
    degraded: body.degraded === true,
  }
}


function parseInteractiveReply(
  r: Record<string, unknown>,
  type: 'buttons' | 'list',
): KiesseOutboundReply | null {
  const bodyText = asString(r.text).trim()
  if (!bodyText || !Array.isArray(r.items)) return null
  const maxItems = type === 'list' ? 10 : 3
  const maxTitle = type === 'list' ? 24 : 20
  const items: KiesseInteractiveItem[] = []
  const seen = new Set<string>()
  for (const raw of r.items) {
    if (!raw || typeof raw !== 'object') continue
    const it = raw as Record<string, unknown>
    const id = asString(it.id).trim()
    const title = asString(it.title).trim()
    if (!id || !title || id.length > 200 || seen.has(id)) continue
    seen.add(id)
    const item: KiesseInteractiveItem = { id, title: title.slice(0, maxTitle) }
    const description = asString(it.description).trim()
    if (type === 'list' && description) item.description = description.slice(0, 72)
    items.push(item)
    if (items.length >= maxItems) break
  }
  if (items.length === 0) return null
  if (type === 'buttons') return { type, text: bodyText.slice(0, 1024), items }
  const list: Extract<KiesseOutboundReply, { type: 'list' }> = {
    type,
    text: bodyText.slice(0, 1024),
    button: (asString(r.button).trim() || 'Escolher acção').slice(0, 20),
    section: (asString(r.section).trim() || 'Opções').slice(0, 24),
    items,
  }
  // Keep the sections, header and footer prepared by mbanji.ao instead of
  // collapsing everything into a single section. Meta limits: 10 sections,
  // 10 rows in total, section title 24, header/footer 60 characters.
  const sections = parseListSections(r.sections)
  if (sections) list.sections = sections
  const header = asString(r.header).trim()
  const footer = asString(r.footer).trim()
  if (header) list.header = header.slice(0, 60)
  if (footer) list.footer = footer.slice(0, 60)
  return list
}

function parseListSections(raw: unknown): KiesseListSection[] | null {
  if (!Array.isArray(raw)) return null
  const sections: KiesseListSection[] = []
  const seen = new Set<string>()
  let total = 0
  for (const sec of raw.slice(0, 10)) {
    if (!sec || typeof sec !== 'object') continue
    const so = sec as Record<string, unknown>
    const rowsRaw = Array.isArray(so.rows) ? so.rows : Array.isArray(so.items) ? so.items : []
    const rows: KiesseInteractiveItem[] = []
    for (const rr of rowsRaw) {
      if (total >= 10) break
      if (!rr || typeof rr !== 'object') continue
      const ro = rr as Record<string, unknown>
      const id = asString(ro.id).trim()
      const title = asString(ro.title).trim()
      if (!id || !title || id.length > 200 || seen.has(id)) continue
      seen.add(id)
      const row: KiesseInteractiveItem = { id, title: title.slice(0, 24) }
      const description = asString(ro.description).trim()
      if (description) row.description = description.slice(0, 72)
      rows.push(row)
      total++
    }
    if (rows.length > 0) {
      sections.push({ title: (asString(so.title).trim() || 'Opções').slice(0, 24), rows })
    }
    if (total >= 10) break
  }
  return sections.length > 0 ? sections : null
}

export interface CallKiesseArgs {
  config: KiesseBridgeConfig
  /** Customer's number; only the digits are sent. */
  phone: string
  /** Meta's wamid of the inbound message — Kiesse's idempotency key. */
  wamid: string
  /** The customer's latest text. */
  text: string
  /** Recent conversation (oldest first), already including `text`. */
  history: KiesseHistoryItem[]
  /** Optional Meta phone_number_id so Kiesse routes 050 (Partners) vs 501 (Clients). */
  phoneNumberId?: string
  /**
   * Optional id of the tapped reply button / list row (Partners 050).
   * Sent only when non-empty, so plain-text requests keep the same body.
   */
  interactiveId?: string
  fetchImpl?: typeof fetch
  now?: () => number
}

/**
 * Ask the Kiesse brain for the next reply. Throws KiesseBridgeError on any
 * transport/HTTP/shape problem (callers log it and leave the thread for a human).
 */
export async function callKiesseBrain(
  args: CallKiesseArgs,
): Promise<KiesseBrainResult> {
  const { config, phone, wamid, text, history } = args
  const fetchImpl = args.fetchImpl ?? fetch
  const now = args.now ?? Date.now

  const payload: Record<string, unknown> = {
    phone: digitsOnly(phone),
    wamid,
    text,
    history: history.slice(-MAX_HISTORY),
  }
  if (args.phoneNumberId && args.phoneNumberId.trim()) {
    payload.phone_number_id = args.phoneNumberId.trim()
  }
  if (args.interactiveId && args.interactiveId.trim()) {
    payload.interactive_id = args.interactiveId.trim().slice(0, 200)
  }
  const body = JSON.stringify(payload)
  const timestamp = String(Math.floor(now() / 1000))

  let res: Response
  try {
    res = await fetchImpl(config.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-Kiesse-Timestamp': timestamp,
        'X-Kiesse-Signature': signKiesseRequest(config.secret, timestamp, body),
      },
      body,
      signal: AbortSignal.timeout(config.timeoutMs),
    })
  } catch (err) {
    const timedOut = err instanceof Error && err.name === 'TimeoutError'
    throw new KiesseBridgeError(
      timedOut ? 'Kiesse request timed out' : 'Kiesse request failed',
    )
  }

  if (!res.ok) {
    throw new KiesseBridgeError(`Kiesse answered HTTP ${res.status}`, res.status)
  }
  let json: unknown
  try {
    json = await res.json()
  } catch {
    throw new KiesseBridgeError('Kiesse returned invalid JSON', res.status)
  }
  return parseKiesseResponse(json)
}
