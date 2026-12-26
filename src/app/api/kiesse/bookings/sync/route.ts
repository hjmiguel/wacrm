import { supabaseAdmin } from '@/lib/ai/admin-client'
import { mirrorConfig } from '@/lib/kiesse/native-mirror'
import { MAX_BOOKING_SNAPSHOT, verifyBookingSignature, parseBookingSnapshot, snapshotFingerprint } from '@/lib/kiesse/booking-sync'
import { dispatchDealStageChanged } from '@/lib/automations/deal-stage-events'

export const runtime = 'nodejs'
const reply = (state: string, status=200) => Response.json({state},{status,headers:{'Cache-Control':'no-store'}})

async function readProjectionDeal(
  accountId: string,
  bookingId: number,
  role: 'clientes' | 'parceiros',
  testMode: boolean,
): Promise<{ dealId: string; pipelineId: string; stageId: string; contactId: string | null; stageName: string | null } | null> {
  const admin = supabaseAdmin()
  const { data: proj } = await admin
    .from('kiesse_booking_projection')
    .select('deal_id')
    .eq('account_id', accountId)
    .eq('booking_id', bookingId)
    .eq('role', role)
    .eq('test_mode', testMode)
    .maybeSingle()
  const dealId = (proj as { deal_id?: string | null } | null)?.deal_id
  if (!dealId) return null

  const { data: deal } = await admin
    .from('deals')
    .select('id, pipeline_id, stage_id, contact_id')
    .eq('id', dealId)
    .eq('account_id', accountId)
    .maybeSingle()
  if (!deal) return null
  const d = deal as { id: string; pipeline_id: string; stage_id: string; contact_id: string | null }

  const { data: stage } = await admin
    .from('pipeline_stages')
    .select('name')
    .eq('id', d.stage_id)
    .maybeSingle()

  return {
    dealId: d.id,
    pipelineId: d.pipeline_id,
    stageId: d.stage_id,
    contactId: d.contact_id ?? null,
    stageName: (stage as { name?: string | null } | null)?.name ?? null,
  }
}

export async function POST(request: Request) {
  const secret=process.env.KIESSE_BOOKING_SYNC_SECRET ?? ''
  const pilot=process.env.KIESSE_BOOKING_SYNC_PILOT_PHONE ?? ''
  const testMode=process.env.KIESSE_BOOKING_SYNC_TEST_MODE
  // MBA-98: 'all' aceita reservas de qualquer telefone E.164 (produção); omissão/'pilot' mantém o piloto.
  const scope=(process.env.KIESSE_BOOKING_SYNC_SCOPE ?? 'pilot').trim()
  const mirror=mirrorConfig()
  if(process.env.KIESSE_BOOKING_SYNC_ENABLED!=='true' || secret.length<32 || !mirror
    || secret===mirror.secret || secret===process.env.KIESSE_BRAIN_SECRET
    || secret===process.env.KIESSE_CRM_DECISION_SECRET || secret===process.env.KIESSE_CRM_BUSINESS_SECRET
    || !/^\+2449\d{8}$/.test(pilot) || !['true','false'].includes(testMode??'')
    || !['pilot','all'].includes(scope)) return reply('disabled',404)
  const reader=request.body?.getReader()
  if(!reader) return reply('invalid',400)
  const chunks: Uint8Array[]=[]
  let size=0
  try {
    for(;;) {
      const {done,value}=await reader.read()
      if(done) break
      size+=value.byteLength
      if(size>MAX_BOOKING_SNAPSHOT) { await reader.cancel(); return reply('too_large',413) }
      chunks.push(value)
    }
  } catch { return reply('invalid',400) } finally { reader.releaseLock() }
  const raw=Buffer.concat(chunks,size)
  if(!verifyBookingSignature(raw,request.headers.get('x-kiesse-timestamp')??'',request.headers.get('x-kiesse-signature')??'',secret)) return reply('unauthorized',401)
  const event=parseBookingSnapshot(raw)
  if(!event || (scope!=='all' && event.phone!==pilot) || event.test_mode!==(testMode==='true')) return reply('invalid_event',422)
  try {
    // Capture previous stage before atomic sync so we only dispatch when the stage truly changes.
    const previousDeal = await readProjectionDeal(mirror.accountId, event.booking_id, event.role, event.test_mode).catch(() => null)

    // Snapshot only; never calls Meta, AI, booking creation, or a payment gateway.
    const {data,error}=await supabaseAdmin().rpc('sync_kiesse_booking',{
      p_account_id:mirror.accountId,p_booking_id:event.booking_id,p_role:event.role,
      p_test_mode:event.test_mode,p_revision:event.revision,p_fingerprint:snapshotFingerprint(event),
      p_phone:event.phone,p_approval:event.approval,p_payment:event.payment,
      p_amount_minor:event.amount_minor,p_has_reference:event.has_reference
    })
    if(error || !data || !['synced','stale','duplicate','conflict'].includes(data.state)) return reply('unavailable',503)

    // Only dispatch deal_stage_changed on a genuinely synced state transition (never on duplicate/stale/conflict).
    if (data.state === 'synced') {
      void (async () => {
        try {
          const currentDeal = await readProjectionDeal(mirror.accountId, event.booking_id, event.role, event.test_mode)
          if (currentDeal && previousDeal?.stageId !== currentDeal.stageId) {
            await dispatchDealStageChanged({
              accountId: mirror.accountId,
              dealId: currentDeal.dealId,
              pipelineId: currentDeal.pipelineId,
              fromStageId: previousDeal?.stageId ?? null,
              toStageId: currentDeal.stageId,
              stageName: currentDeal.stageName,
              contactId: currentDeal.contactId,
              bookingId: event.booking_id,
              bookingRevision: event.revision,
            })
          }
        } catch (dispatchErr) {
          console.error('[kiesse/bookings/sync] deal_stage_changed dispatch failed:', dispatchErr)
        }
      })()
    }

    return reply(data.state,data.state==='conflict'?409:200)
  } catch { return reply('unavailable',503) }
}
