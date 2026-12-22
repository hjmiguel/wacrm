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

export interface KiesseBrainResult {
  replies: string[]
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
  if (Array.isArray(body.replies)) {
    for (const item of body.replies) {
      if (!item || typeof item !== 'object') continue
      const r = item as Record<string, unknown>
      const text = asString(r.text).trim()
      if (r.type === 'text' && text) replies.push(text.slice(0, 4000))
    }
  }
  const h =
    body.handoff && typeof body.handoff === 'object'
      ? (body.handoff as Record<string, unknown>)
      : {}
  const requested = h.requested === true
  if (replies.length === 0 && !requested) {
    throw new KiesseBridgeError('Kiesse returned no reply and no handoff')
  }
  return {
    replies,
    handoff: {
      requested,
      reason: asString(h.reason).slice(0, 500),
      summary: asString(h.summary).slice(0, 1500),
    },
    degraded: body.degraded === true,
  }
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
