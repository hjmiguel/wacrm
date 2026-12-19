import { supabaseAdmin } from '@/lib/ai/admin-client'
import { mirrorConfig } from '@/lib/kiesse/native-mirror'
import { MAX_BOOKING_SNAPSHOT, verifyBookingSignature, parseBookingSnapshot, snapshotFingerprint } from '@/lib/kiesse/booking-sync'

export const runtime = 'nodejs'
const reply = (state: string, status=200) => Response.json({state},{status,headers:{'Cache-Control':'no-store'}})
export async function POST(request: Request) {
  const secret=process.env.KIESSE_BOOKING_SYNC_SECRET ?? ''
  const pilot=process.env.KIESSE_BOOKING_SYNC_PILOT_PHONE ?? ''
  const testMode=process.env.KIESSE_BOOKING_SYNC_TEST_MODE
  const mirror=mirrorConfig()
  if(process.env.KIESSE_BOOKING_SYNC_ENABLED!=='true' || secret.length<32 || !mirror
    || secret===mirror.secret || secret===process.env.KIESSE_BRAIN_SECRET
    || secret===process.env.KIESSE_CRM_DECISION_SECRET || secret===process.env.KIESSE_CRM_BUSINESS_SECRET
    || !/^\+2449\d{8}$/.test(pilot) || !['true','false'].includes(testMode??'')) return reply('disabled',404)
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
  if(!event || event.phone!==pilot || event.test_mode!==(testMode==='true')) return reply('invalid_event',422)
  try {
    // Snapshot only; never calls Meta, AI, booking creation, or a payment gateway.
    const {data,error}=await supabaseAdmin().rpc('sync_kiesse_booking',{
      p_account_id:mirror.accountId,p_booking_id:event.booking_id,p_role:event.role,
      p_test_mode:event.test_mode,p_revision:event.revision,p_fingerprint:snapshotFingerprint(event),
      p_phone:event.phone,p_approval:event.approval,p_payment:event.payment,
      p_amount_minor:event.amount_minor,p_has_reference:event.has_reference
    })
    if(error || !data || !['synced','stale','duplicate','conflict'].includes(data.state)) return reply('unavailable',503)
    return reply(data.state,data.state==='conflict'?409:200)
  } catch { return reply('unavailable',503) }
}
