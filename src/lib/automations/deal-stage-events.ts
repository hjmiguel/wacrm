import { runAutomationsForTrigger } from '@/lib/automations/engine'

export interface DealStageChangedEventInput {
  accountId: string
  dealId: string
  pipelineId: string
  fromStageId?: string | null
  toStageId: string
  stageName?: string | null
  contactId?: string | null
  bookingId?: number
  bookingRevision?: number
}

export interface DealStageDispatchResult {
  dispatched: boolean
  reason?: 'unchanged' | 'invalid' | 'error'
  dedupeKey?: string
}

/**
 * Deterministic deduplication key for deal_stage_changed executions.
 * Includes bookingRevision when originated from Kiesse booking sync so
 * an idempotent replay never executes the same automation twice.
 */
export function buildDealStageDedupeKey(input: {
  dealId: string
  toStageId: string
  fromStageId?: string | null
  bookingRevision?: number
}): string {
  if (typeof input.bookingRevision === 'number' && Number.isSafeInteger(input.bookingRevision) && input.bookingRevision > 0) {
    return `deal_stage_changed:${input.dealId}:${input.toStageId}:rev:${input.bookingRevision}`
  }
  const from = input.fromStageId?.trim() || 'new'
  return `deal_stage_changed:${input.dealId}:${from}:${input.toStageId}`
}

/**
 * Dispatches deal_stage_changed automations safely and non-destructively.
 * Ignores no-op transitions where fromStageId === toStageId.
 * Never throws to callers.
 */
export async function dispatchDealStageChanged(
  input: DealStageChangedEventInput,
): Promise<DealStageDispatchResult> {
  const toStageId = input.toStageId?.trim() ?? ''
  const fromStageId = input.fromStageId?.trim() ?? null
  if (!input.accountId || !input.dealId || !input.pipelineId || !toStageId) {
    return { dispatched: false, reason: 'invalid' }
  }
  if (fromStageId && fromStageId === toStageId) {
    return { dispatched: false, reason: 'unchanged' }
  }

  const dedupeKey = buildDealStageDedupeKey({
    dealId: input.dealId,
    toStageId,
    fromStageId,
    bookingRevision: input.bookingRevision,
  })

  try {
    await runAutomationsForTrigger({
      accountId: input.accountId,
      triggerType: 'deal_stage_changed',
      contactId: input.contactId ?? null,
      context: {
        deal_id: input.dealId,
        pipeline_id: input.pipelineId,
        from_stage_id: fromStageId,
        to_stage_id: toStageId,
        stage_name: input.stageName ?? undefined,
        booking_id: input.bookingId,
        booking_revision: input.bookingRevision,
        dedupe_key: dedupeKey,
      },
    })
    return { dispatched: true, dedupeKey }
  } catch (err) {
    console.error('[automations] deal_stage_changed dispatch failed:', err)
    return { dispatched: false, reason: 'error', dedupeKey }
  }
}
