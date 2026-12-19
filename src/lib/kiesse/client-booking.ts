import { createHmac, randomBytes } from 'node:crypto'
import { supabaseAdmin } from '@/lib/ai/admin-client'
import {
  parseBookingSnapshot,
  snapshotFingerprint,
  type BookingSnapshot,
} from '@/lib/kiesse/booking-sync'

export type ClientBookingScope = {
  accountId: string
  actorId: string
  phoneNumberId: string
  phone: string
}

export type ClientBookingService = 'hotel' | 'space' | 'tour' | 'event' | 'boat'

export type ClientBookingDraft = {
  service: ClientBookingService
  offer_id: number
  start_date: string
  end_date: string
  guests: number
  expected_amount_minor: number
  room_id?: number
  start_time?: string
  duration_hours?: number
}

export type ClientBookingCommand =
  | { action: 'prepare'; args: ClientBookingDraft }
  | { action: 'execute'; args: { ticket: string; confirmed: true } }
  | { action: 'payment_status'; args: { booking_id: number } }

export type PipelineSyncState =
  | 'synced'
  | 'stale'
  | 'duplicate'
  | 'conflict'
  | 'disabled'
  | 'skipped'
  | 'unavailable'

const record = (x: unknown): Record<string, unknown> | null =>
  x && typeof x === 'object' && !Array.isArray(x) ? (x as Record<string, unknown>) : null

const int = (x: unknown, lo = 1, hi = Number.MAX_SAFE_INTEGER): x is number =>
  typeof x === 'number' && Number.isSafeInteger(x) && x >= lo && x <= hi

const isoDate = (x: unknown): x is string =>
  typeof x === 'string' &&
  /^\d{4}-\d{2}-\d{2}$/.test(x) &&
  Number.isFinite(Date.parse(x + 'T00:00:00Z')) &&
  new Date(x + 'T00:00:00Z').toISOString().slice(0, 10) === x

function exact(o: Record<string, unknown>, allowed: string[], required = allowed): boolean {
  return (
    Object.keys(o).every((k) => allowed.includes(k)) &&
    required.every((k) => Object.hasOwn(o, k))
  )
}

export function parseClientCommand(input: unknown): ClientBookingCommand | null {
  const body = record(input)
  const args = record(body?.args)
  if (!body || !args || !exact(body, ['action', 'args'])) return null

  if (body.action === 'payment_status' && exact(args, ['booking_id']) && int(args.booking_id)) {
    return { action: 'payment_status', args: { booking_id: args.booking_id } }
  }

  if (
    body.action === 'execute' &&
    exact(args, ['ticket', 'confirmed']) &&
    args.confirmed === true &&
    typeof args.ticket === 'string' &&
    /^[A-Za-z0-9_.=-]{32,4096}$/.test(args.ticket)
  ) {
    return { action: 'execute', args: { ticket: args.ticket, confirmed: true } }
  }

  if (
    body.action !== 'prepare' ||
    !exact(
      args,
      [
        'service',
        'offer_id',
        'start_date',
        'end_date',
        'guests',
        'expected_amount_minor',
        'room_id',
        'start_time',
        'duration_hours',
      ],
      ['service', 'offer_id', 'start_date', 'end_date', 'guests', 'expected_amount_minor']
    )
  ) {
    return null
  }

  if (
    !['hotel', 'space', 'tour', 'event', 'boat'].includes(String(args.service)) ||
    !int(args.offer_id) ||
    !isoDate(args.start_date) ||
    !isoDate(args.end_date) ||
    args.end_date < args.start_date ||
    !int(args.guests, 1, 100) ||
    !int(args.expected_amount_minor, 1, 99_999_999_999)
  ) {
    return null
  }

  if (['hotel', 'space'].includes(String(args.service)) && args.end_date <= args.start_date) {
    return null
  }
  if (args.service === 'hotel' ? !int(args.room_id) : args.room_id !== undefined) {
    return null
  }
  if (
    args.service === 'boat'
      ? typeof args.start_time !== 'string' ||
        !/^([01]\d|2[0-3]):[0-5]\d$/.test(args.start_time) ||
        !int(args.duration_hours, 1, 168)
      : args.start_time !== undefined || args.duration_hours !== undefined
  ) {
    return null
  }

  return { action: 'prepare', args: args as unknown as ClientBookingDraft }
}

export function clientBookingEnabled(
  scope: ClientBookingScope,
  env: NodeJS.ProcessEnv = process.env
): boolean {
  const secret = env.KIESSE_CRM_CLIENT_BOOKING_SECRET ?? ''
  return (
    env.KIESSE_CRM_CLIENT_BOOKING_ENABLED === 'true' &&
    secret.length >= 32 &&
    ![
      env.KIESSE_CRM_BUSINESS_SECRET,
      env.KIESSE_CRM_DECISION_SECRET,
      env.KIESSE_CRM_BOOKING_SYNC_SECRET,
      env.KIESSE_BOOKING_SYNC_SECRET,
    ].includes(secret) &&
    env.KIESSE_CRM_CLIENT_BOOKING_WORKSPACE_ID === scope.accountId &&
    env.KIESSE_CRM_CLIENT_BOOKING_PHONE_NUMBER_ID === scope.phoneNumberId &&
    env.KIESSE_CRM_CLIENT_BOOKING_PILOT_PHONE === scope.phone &&
    /^[0-9]{5,32}$/.test(scope.phoneNumberId) &&
    /^\+2449\d{8}$/.test(scope.phone) &&
    /^[a-f0-9-]{36}$/i.test(scope.actorId)
  )
}

/** Never exposes a provider reference or triggers payment. Native worker remains owner. */
export function sanitizeClientResult(
  action: ClientBookingCommand,
  raw: unknown
): Record<string, unknown> {
  const d = record(raw)
  const fail = { state: action.action === 'execute' ? 'uncertain' : 'unavailable' }
  if (!d) return fail

  if (
    [
      'disabled',
      'authentication_required',
      'not_eligible',
      'price_changed',
      'invalid_ticket',
      'confirmation_required',
      'uncertain',
      'unavailable',
      'expired',
    ].includes(String(d.state))
  ) {
    return { state: d.state }
  }

  if (
    action.action === 'prepare' &&
    d.state === 'prepared' &&
    typeof d.ticket === 'string' &&
    /^[A-Za-z0-9_.=-]{32,4096}$/.test(d.ticket) &&
    d.expires_in === 180 &&
    d.amount_minor === action.args.expected_amount_minor &&
    typeof d.service_title === 'string' &&
    d.service_title.length <= 200
  ) {
    return {
      state: 'prepared',
      ticket: d.ticket,
      expires_in: 180,
      amount_minor: d.amount_minor,
      service_title: d.service_title,
      ...action.args,
    }
  }

  if (
    action.action === 'execute' &&
    d.state === 'created' &&
    int(d.booking_id) &&
    d.approval === 'pending' &&
    d.payment === 'unpaid' &&
    d.has_reference === false &&
    int(d.amount_minor)
  ) {
    return {
      state: 'created',
      booking_id: d.booking_id,
      approval: 'pending',
      payment: 'unpaid',
      amount_minor: d.amount_minor,
      has_reference: false,
    }
  }

  if (
    action.action === 'payment_status' &&
    d.state === 'found' &&
    d.booking_id === action.args.booking_id &&
    ['pending', 'approved', 'rejected', 'expired'].includes(String(d.approval)) &&
    ['unpaid', 'paid'].includes(String(d.payment)) &&
    int(d.amount_minor, 0) &&
    typeof d.has_reference === 'boolean'
  ) {
    if ((d.has_reference || d.payment === 'paid') && (d.approval !== 'approved' || d.amount_minor <= 0)) {
      return fail
    }
    return {
      state: 'found',
      booking_id: d.booking_id,
      approval: d.approval,
      payment: d.payment,
      amount_minor: d.amount_minor,
      has_reference: d.has_reference,
    }
  }

  return fail
}

export function buildClientBookingSnapshot(
  scope: ClientBookingScope,
  result: Record<string, unknown>,
  revision = Math.floor(Date.now() / 1000)
): BookingSnapshot | null {
  if (result.state !== 'created' && result.state !== 'found') return null
  const candidate = {
    version: 1,
    booking_id: result.booking_id,
    role: 'clientes',
    test_mode: true,
    revision,
    phone: scope.phone,
    approval: result.approval,
    payment: result.payment,
    amount_minor: result.amount_minor,
    has_reference: result.has_reference,
  }
  return parseBookingSnapshot(Buffer.from(JSON.stringify(candidate), 'utf8'))
}

type RpcFn = (
  fn: string,
  args: Record<string, unknown>
) => Promise<{ data: { state?: string } | null; error: unknown }>

export async function syncClientBookingPipeline(
  scope: ClientBookingScope,
  result: Record<string, unknown>,
  options?: { rpc?: RpcFn; env?: NodeJS.ProcessEnv; now?: number }
): Promise<PipelineSyncState> {
  const env = options?.env ?? process.env
  if (env.KIESSE_BOOKING_SYNC_ENABLED !== 'true') return 'disabled'

  const revision = Math.max(1, Math.floor((options?.now ?? Date.now()) / 1000))
  const snapshot = buildClientBookingSnapshot(scope, result, revision)
  if (!snapshot) return 'skipped'

  try {
    const rpc: RpcFn =
      options?.rpc ??
      ((fn, args) =>
        supabaseAdmin().rpc(fn, args) as unknown as Promise<{
          data: { state?: string } | null
          error: unknown
        }>)
    const { data, error } = await rpc('sync_kiesse_booking', {
      p_account_id: scope.accountId,
      p_booking_id: snapshot.booking_id,
      p_role: snapshot.role,
      p_test_mode: snapshot.test_mode,
      p_revision: snapshot.revision,
      p_fingerprint: snapshotFingerprint(snapshot),
      p_phone: snapshot.phone,
      p_approval: snapshot.approval,
      p_payment: snapshot.payment,
      p_amount_minor: snapshot.amount_minor,
      p_has_reference: snapshot.has_reference,
    })
    const state = data?.state
    if (
      !error &&
      (state === 'synced' || state === 'stale' || state === 'duplicate' || state === 'conflict')
    ) {
      return state
    }
    return 'unavailable'
  } catch {
    return 'unavailable'
  }
}

export async function commandClientBooking(
  scope: ClientBookingScope,
  command: ClientBookingCommand,
  options?: { fetchFn?: typeof fetch; env?: NodeJS.ProcessEnv; now?: number }
): Promise<Record<string, unknown>> {
  const env = options?.env ?? process.env
  if (!clientBookingEnabled(scope, env)) return { state: 'disabled' }

  const requestId = randomBytes(16).toString('hex')
  const timestamp = Math.floor((options?.now ?? Date.now()) / 1000).toString()
  const body = JSON.stringify({
    version: 1,
    request_id: requestId,
    workspace_id: scope.accountId,
    actor_id: scope.actorId,
    phone_number_id: scope.phoneNumberId,
    phone: scope.phone,
    action: command.action,
    args: command.args,
  })
  const signature = createHmac('sha256', env.KIESSE_CRM_CLIENT_BOOKING_SECRET!)
    .update('kiesse-client-booking-v1.' + timestamp + '.' + body)
    .digest('hex')

  const fetchFn = options?.fetchFn ?? fetch
  try {
    const r = await fetchFn('https://mbanji.ao/api/kiesse/crm/business/client-booking', {
      method: 'POST',
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(10000),
      headers: {
        'Content-Type': 'application/json',
        'X-Kiesse-Timestamp': timestamp,
        'X-Kiesse-Signature': signature,
      },
      body,
    })
    const d = await r.json()
    if (r.ok && d?.version === 1 && d.request_id === requestId) {
      return sanitizeClientResult(command, d.result)
    }
  } catch {
    /* A transport timeout after a write is uncertain, never retried by the CRM. */
  }
  return { state: command.action === 'execute' ? 'uncertain' : 'unavailable' }
}
