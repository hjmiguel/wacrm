import { createHmac, randomBytes } from 'node:crypto'

type Scope = { accountId: string; userId: string; phoneNumberId: string; phone: string }
type Action = { action: 'prepare'; args: { booking_id: number; decision: 'confirmar' | 'recusar' } }
  | { action: 'execute'; args: { ticket: string; confirmed: true } }

export function decisionEnabled(scope: Scope): boolean {
  return process.env.KIESSE_CRM_DECISION_ENABLED === 'true'
    && (process.env.KIESSE_CRM_DECISION_SECRET ?? '').length >= 32
    && process.env.KIESSE_CRM_DECISION_SECRET !== process.env.KIESSE_CRM_BUSINESS_SECRET
    && process.env.KIESSE_CRM_DECISION_WORKSPACE_ID === scope.accountId
    && process.env.KIESSE_CRM_DECISION_PHONE_NUMBER_ID === scope.phoneNumberId
    && process.env.KIESSE_CRM_DECISION_PILOT_PHONE === scope.phone
    && /^[0-9]{5,32}$/.test(scope.phoneNumberId)
    && /^\+2449[0-9]{8}$/.test(scope.phone)
    && /^[a-f0-9-]{36}$/i.test(scope.userId)
}

export async function commandKiesseDecision(scope: Scope, input: Action): Promise<Record<string, unknown>> {
  if (!decisionEnabled(scope)) return { state: 'disabled' }
  const requestId = randomBytes(16).toString('hex')
  const timestamp = Math.floor(Date.now() / 1000).toString()
  const body = JSON.stringify({ version: 1, request_id: requestId, workspace_id: scope.accountId,
    phone_number_id: scope.phoneNumberId, phone: scope.phone, actor_id: scope.userId,
    action: input.action, args: input.args })
  const signature = createHmac('sha256', process.env.KIESSE_CRM_DECISION_SECRET!)
    .update('kiesse-decision-v1.' + timestamp + '.' + body).digest('hex')
  try {
    const response = await fetch('https://mbanji.ao/api/kiesse/crm/business/decision', {
      method: 'POST', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(10000),
      headers: { 'Content-Type': 'application/json', 'X-Kiesse-Timestamp': timestamp, 'X-Kiesse-Signature': signature }, body,
    })
    const data = await response.json()
    if (!response.ok || data?.version !== 1 || data?.request_id !== requestId || !data.result || typeof data.result !== 'object' || Array.isArray(data.result))
      return { state: input.action === 'execute' ? 'uncertain' : 'unavailable' }
    return data.result
  } catch {
    // Never retry a command: the commercial state may have changed after the request timeout.
    return { state: input.action === 'execute' ? 'uncertain' : 'unavailable' }
  }
}
