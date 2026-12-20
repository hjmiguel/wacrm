import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { dispatchDealStageChanged } from '@/lib/automations/deal-stage-events'

export const runtime = 'nodejs'

/**
 * Dispatches deal_stage_changed automations when a CRM user creates a deal
 * or moves an existing deal to a different pipeline stage.
 */
export async function POST(request: Request) {
  let accountId: string
  try {
    const ctx = await requireRole('agent')
    accountId = ctx.accountId
  } catch (err) {
    return toErrorResponse(err)
  }

  const body = await request.json().catch(() => null)
  const dealId = typeof body?.deal_id === 'string' ? body.deal_id.trim() : ''
  const toStageId = typeof body?.to_stage_id === 'string' ? body.to_stage_id.trim() : ''
  const fromStageId = typeof body?.from_stage_id === 'string' ? body.from_stage_id.trim() : null

  if (!dealId || !toStageId) {
    return NextResponse.json({ error: 'deal_id and to_stage_id required' }, { status: 400 })
  }
  if (fromStageId && fromStageId === toStageId) {
    return NextResponse.json({ dispatched: false, reason: 'unchanged' })
  }

  const admin = supabaseAdmin()
  const { data: deal, error: dealErr } = await admin
    .from('deals')
    .select('id, pipeline_id, stage_id, contact_id')
    .eq('id', dealId)
    .eq('account_id', accountId)
    .maybeSingle()

  if (dealErr || !deal) {
    return NextResponse.json({ error: 'deal not found' }, { status: 404 })
  }
  const d = deal as { id: string; pipeline_id: string; stage_id: string; contact_id: string | null }

  const { data: stage } = await admin
    .from('pipeline_stages')
    .select('name')
    .eq('id', toStageId)
    .eq('pipeline_id', d.pipeline_id)
    .maybeSingle()

  const result = await dispatchDealStageChanged({
    accountId,
    dealId: d.id,
    pipelineId: d.pipeline_id,
    fromStageId,
    toStageId,
    stageName: (stage as { name?: string | null } | null)?.name ?? null,
    contactId: d.contact_id ?? null,
  })

  return NextResponse.json(result)
}
