import { isKiesseChannel, type KiesseChannel } from './handoff'

export const DEFAULT_CRM_BASE_URL = 'https://crm.mbanji.ao'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const E164_DIGITS_RE = /^[1-9]\d{7,14}$/

export const CHANNEL_LABELS: Record<KiesseChannel, string> = {
  clientes: 'Clientes 501',
  parceiros: 'Parceiros 050',
}

export interface CommercialHandoffSummaryInput {
  channel: KiesseChannel
  reason: string
  requestContext: string
  bookingRef?: string | number | null
  lastQuestion: string
  conversationId?: string | null
  crmBaseUrl?: string
  testMode?: boolean
}

export interface CommercialHandoffSummaryResult {
  channel: KiesseChannel
  channelLabel: string
  reason: string
  requestContext: string
  bookingRef: string | null
  lastQuestion: string
  inboxUrl: string
  text: string
}

export function normalizeDigits(value: string): string {
  return value.replace(/\D+/g, '')
}

export function isValidE164Digits(digits: string): boolean {
  return E164_DIGITS_RE.test(digits)
}

/**
 * Formats a configured commercial destination phone for display.
 * Returns empty string if no valid E.164 destination is configured (no hardcoded fallback).
 */
export function formatCommercialPhoneDisplay(phone?: string | null): string {
  if (!phone) return ''
  const digits = normalizeDigits(phone)
  if (!isValidE164Digits(digits)) return ''
  if (digits.startsWith('244') && digits.length === 12) {
    return `+244 ${digits.slice(3, 6)} ${digits.slice(6, 9)} ${digits.slice(9, 12)}`
  }
  return `+${digits}`
}

/**
 * Defensive data-minimization sanitizer for commercial handoff summary fields.
 * Removes OTPs/PINs, passwords/tokens/JWTs, IBANs, card-like numbers,
 * Multicaixa payment references, NIF/BI identifiers, raw URLs, and long text.
 */
export function sanitizeCommercialField(raw: unknown, maxLen = 220): string {
  if (typeof raw !== 'string') return ''
  let text = raw.replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim()
  if (!text) return ''

  // Remove raw URLs (only the CRM authenticated link is emitted explicitly).
  text = text.replace(/https?:\/\/\S+/gi, '[link omitido]')

  // Remove JWTs and API key / secret tokens.
  text = text.replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g, '[credencial omitida]')
  text = text.replace(/\b(?:sk|pk|whsec|ghp|gho|xox[baprs])_[A-Za-z0-9_-]{8,}\b/gi, '[credencial omitida]')
  text = text.replace(/\bBearer\s+[A-Za-z0-9._~+\/-]{8,}=*/gi, '[credencial omitida]')

  // Remove labeled credentials, OTPs, PINs, passwords.
  text = text.replace(
    /\b(?:otp|pin|password|passwd|senha|palavra[- ]?passe|token|secret|segredo|chave\s+api|c[oó]digo(?:\s+de)?\s+(?:acesso|verifica[cç][aã]o|autentica[cç][aã]o|seguran[cç]a))\s*[:=]?\s*[^,;]+/gi,
    '[credencial omitida]',
  )

  // Remove IBANs (e.g. AO06..., PT50...) and card-like sequences (12-19 digits).
  text = text.replace(/\b[A-Z]{2}\d{2}[A-Z0-9 ]{11,30}\b/gi, '[dados bancários omitidos]')
  text = text.replace(/(?<!\d)(?:\d[ -]?){12,19}(?!\d)/g, '[dados de pagamento omitidos]')

  // Remove Multicaixa payment entity/reference pairs or labeled payment references.
  text = text.replace(
    /\b(?:entidade|refer[eê]ncia(?:\s+multicaixa|\s+de\s+pagamento)?|multicaixa)\s*[:#=-]?\s*\d[\d\s-]{4,14}/gi,
    '[referência de pagamento omitida]',
  )

  // Remove Angolan NIF / BI document numbers when labeled.
  text = text.replace(/\b(?:nif|bi|bilhete\s+de\s+identidade|passaporte)\s*[:#=-]?\s*[A-Z0-9-]{6,20}/gi, '[documento omitido]')

  // Standalone 4-8 digit OTP-like codes.
  if (/^\d{4,8}$/.test(text)) return '[código omitido]'

  text = text.replace(/\s{2,}/g, ' ').trim()
  if (text.length > maxLen) {
    text = text.slice(0, Math.max(1, maxLen - 1)).trimEnd() + '…'
  }
  return text
}

export function sanitizeBookingRef(ref: string | number | null | undefined): string | null {
  if (ref === null || ref === undefined) return null
  const raw = String(ref).trim()
  if (!raw) return null
  const m = raw.match(/#?(\d{4,12})/)
  return m ? `Reserva #${m[1]}` : null
}

/**
 * Builds the authenticated CRM deep link for a conversation.
 * Access to /inbox requires an authenticated CRM session (no public tokens).
 */
export function buildAuthenticatedInboxUrl(
  conversationId?: string | null,
  crmBaseUrl = DEFAULT_CRM_BASE_URL,
): string {
  let base = DEFAULT_CRM_BASE_URL
  try {
    const parsed = new URL(crmBaseUrl)
    if (parsed.protocol === 'https:' || parsed.hostname === 'localhost') {
      base = parsed.origin
    }
  } catch {
    base = DEFAULT_CRM_BASE_URL
  }
  const cleanId = typeof conversationId === 'string' ? conversationId.trim() : ''
  if (UUID_RE.test(cleanId)) {
    return `${base}/inbox?c=${encodeURIComponent(cleanId)}`
  }
  return `${base}/inbox`
}

/**
 * Builds the single minimized 5-field summary sent to the configured commercial
 * WhatsApp destination. Never includes full conversation history.
 */
export function buildCommercialHandoffSummary(
  input: CommercialHandoffSummaryInput,
): CommercialHandoffSummaryResult {
  const channel: KiesseChannel = isKiesseChannel(input.channel) ? input.channel : 'clientes'
  const channelLabel = CHANNEL_LABELS[channel]
  const reason = sanitizeCommercialField(input.reason, 160) || 'Pedido de apoio comercial / humano'
  const bookingRef = sanitizeBookingRef(input.bookingRef)
  const rawContext = sanitizeCommercialField(input.requestContext, 220)
  const requestContext = bookingRef
    ? (rawContext && !rawContext.includes(bookingRef) ? `${bookingRef} — ${rawContext}` : (rawContext || bookingRef))
    : (rawContext || 'Sem detalhes adicionais fornecidos')
  const lastQuestion = sanitizeCommercialField(input.lastQuestion, 220) || 'Aguardando resposta da equipa comercial'
  const inboxUrl = buildAuthenticatedInboxUrl(input.conversationId, input.crmBaseUrl)

  const lines: string[] = []
  if (input.testMode) {
    lines.push('[TESTE PILOTO — DADOS SINTÉTICOS]')
  }
  lines.push('Encaminhamento Kiesse — Atendimento Comercial')
  lines.push(`Canal de origem: ${channelLabel}`)
  lines.push(`Motivo: ${reason}`)
  lines.push(`Pedido / Contexto: ${requestContext}`)
  lines.push(`Última questão em aberto: ${lastQuestion}`)
  lines.push(`Atendimento no CRM: ${inboxUrl}`)

  return {
    channel,
    channelLabel,
    reason,
    requestContext,
    bookingRef,
    lastQuestion,
    inboxUrl,
    text: lines.join('\n'),
  }
}

/**
 * Builds the polite customer/partner notice mentioning the configured commercial
 * destination (when configured) without requiring them to repeat their request.
 */
export function buildCustomerHandoffMessage(
  notified: boolean,
  commercialPhone?: string | null,
): string {
  const display = formatCommercialPhoneDisplay(commercialPhone)
  if (!display) {
    return notified
      ? 'Vou encaminhar a sua conversa para a nossa equipa comercial. Já enviámos o resumo do seu pedido, pelo que não precisa de repetir nada.'
      : 'A sua conversa foi encaminhada para a nossa equipa comercial para acompanhamento prioritário — não precisa de repetir o seu pedido.'
  }
  if (notified) {
    return `Vou encaminhar a sua conversa para a nossa equipa comercial. Já enviámos o resumo do seu pedido, pelo que não precisa de repetir nada. Se preferir, pode também contactar directamente o WhatsApp comercial ${display}.`
  }
  return `A sua conversa foi encaminhada para a nossa equipa comercial para acompanhamento prioritário — não precisa de repetir o seu pedido. Se desejar, pode também falar connosco através do WhatsApp comercial ${display}.`
}
