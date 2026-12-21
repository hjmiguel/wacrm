import { supabaseAdmin } from '@/lib/ai/admin-client'
import { MAX_BODY, mirrorConfig, verifyMirrorSignature } from '@/lib/kiesse/native-mirror'
import { parseCustomerDirectoryEvent, customerPilotAllows } from '@/lib/kiesse/customer-directory'
export const runtime = 'nodejs'
export async function POST(request: Request) {
  const config = mirrorConfig()
  if (!config || process.env.KIESSE_CUSTOMER_DIRECTORY_ENABLED !== 'true')
    return Response.json({error:'not_found'}, {status:404})
  const ts=request.headers.get('x-kiesse-timestamp') ?? ''
  const sig=request.headers.get('x-kiesse-signature') ?? ''
  if (!/^\d{10}$/.test(ts) || !/^[a-f0-9]{64}$/i.test(sig))
    return Response.json({error:'unauthorized'}, {status:401})
  const reader=request.body?.getReader()
  if (!reader) return Response.json({error:'invalid_body'}, {status:400})
  const chunks: Uint8Array[]=[]
  let size=0
  try {
    for (;;) {
      const {done,value}=await reader.read()
      if (done) break
      size+=value.byteLength
      if (size>MAX_BODY) {await reader.cancel();return Response.json({error:'too_large'},{status:413})}
      chunks.push(value)
    }
  } catch { return Response.json({error:'invalid_body'},{status:400}) }
  finally {reader.releaseLock()}
  const raw=Buffer.concat(chunks,size)
  if (!verifyMirrorSignature(raw,ts,sig,config.secret))
    return Response.json({error:'unauthorized'},{status:401})
  const event=parseCustomerDirectoryEvent(raw)
  if (!event) return Response.json({error:'invalid_event'},{status:422})
  if (!customerPilotAllows(event,process.env.KIESSE_CUSTOMER_DIRECTORY_PILOT_ID))
    return Response.json({error:'outside_pilot'},{status:403})
  try {
    // Only CRM projection; no registration, session, permissions, notifications or booking side effects.
    const {data,error}=await supabaseAdmin().rpc('sync_kiesse_customer_directory',{
      p_account_id:config.accountId,p_mbanji_user_id:event.mbanji_user_id,
      p_revision:event.revision,p_name:event.name,p_phone_e164:event.phone_e164,
      p_email:event.email,p_account_status:event.account_status,p_phone_verified:event.phone_verified,
    })
    if (error || !data) return Response.json({error:'directory_unavailable'},{status:503})
    if (['revision_conflict','phone_conflict','contact_conflict'].includes(data.result))
      return Response.json(data,{status:409})
    return Response.json(data)
  } catch { return Response.json({error:'directory_unavailable'},{status:503}) }
}
