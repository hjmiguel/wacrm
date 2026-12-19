import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { checkRateLimit, rateLimitResponse } from '@/lib/rate-limit'
import { mirrorConfig } from '@/lib/kiesse/native-mirror'
import { supabaseAdmin } from '@/lib/ai/admin-client'
import { createHmac, randomBytes } from 'node:crypto'

type Scope = { accountId: string; actorId: string; phoneNumberId: string; phone: string }
type Service = 'hotel' | 'space' | 'tour' | 'event' | 'boat'
type Draft = { service: Service; offer_id: number; start_date: string; end_date: string; guests: number; expected_amount_minor: number; room_id?: number; start_time?: string; duration_hours?: number }
type ClientCommand =
  | { action: 'prepare'; args: Draft }
  | { action: 'execute'; args: { ticket: string; confirmed: true } }
  | { action: 'payment_status'; args: { booking_id: number } }

const record = (x: unknown): Record<string, unknown> | null => x && typeof x === 'object' && !Array.isArray(x) ? x as Record<string,unknown> : null
const int = (x: unknown, lo = 1, hi = Number.MAX_SAFE_INTEGER): x is number => typeof x === 'number' && Number.isSafeInteger(x) && x >= lo && x <= hi
const date = (x: unknown): x is string => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x) && Number.isFinite(Date.parse(x+'T00:00:00Z')) && new Date(x+'T00:00:00Z').toISOString().slice(0,10)===x
function exact(o: Record<string, unknown>, allowed: string[], required=allowed): boolean {
  return Object.keys(o).every(k=>allowed.includes(k)) && required.every(k=>Object.hasOwn(o,k))
}
function parseClientCommand(input: unknown): ClientCommand | null {
  const body=record(input), args=record(body?.args)
  if (!body || !args || !exact(body,['action','args'])) return null
  if (body.action === 'payment_status' && exact(args,['booking_id']) && int(args.booking_id)) return {action:'payment_status',args:{booking_id:args.booking_id}}
  if (body.action === 'execute' && exact(args,['ticket','confirmed']) && args.confirmed===true && typeof args.ticket==='string' && /^[A-Za-z0-9_.=-]{32,4096}$/.test(args.ticket)) return {action:'execute',args:{ticket:args.ticket,confirmed:true}}
  if (body.action !== 'prepare' || !exact(args,['service','offer_id','start_date','end_date','guests','expected_amount_minor','room_id','start_time','duration_hours'],['service','offer_id','start_date','end_date','guests','expected_amount_minor'])) return null
  if (!['hotel','space','tour','event','boat'].includes(String(args.service)) || !int(args.offer_id) || !date(args.start_date) || !date(args.end_date) || args.end_date<args.start_date || !int(args.guests,1,100) || !int(args.expected_amount_minor,1,99_999_999_999)) return null
  if (['hotel','space'].includes(String(args.service)) && args.end_date<=args.start_date) return null
  if (args.service==='hotel' ? !int(args.room_id) : args.room_id!==undefined) return null
  if (args.service==='boat' ? typeof args.start_time!=='string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(args.start_time) || !int(args.duration_hours,1,168) : args.start_time!==undefined || args.duration_hours!==undefined) return null
  return {action:'prepare',args:args as unknown as Draft}
}

function clientBookingEnabled(scope: Scope): boolean {
  const secret=process.env.KIESSE_CRM_CLIENT_BOOKING_SECRET??''
  return process.env.KIESSE_CRM_CLIENT_BOOKING_ENABLED==='true' && secret.length>=32
    && ![process.env.KIESSE_CRM_BUSINESS_SECRET,process.env.KIESSE_CRM_DECISION_SECRET,process.env.KIESSE_CRM_BOOKING_SYNC_SECRET].includes(secret)
    && process.env.KIESSE_CRM_CLIENT_BOOKING_WORKSPACE_ID===scope.accountId
    && process.env.KIESSE_CRM_CLIENT_BOOKING_PHONE_NUMBER_ID===scope.phoneNumberId
    && process.env.KIESSE_CRM_CLIENT_BOOKING_PILOT_PHONE===scope.phone
    && /^[0-9]{5,32}$/.test(scope.phoneNumberId) && /^\+2449\d{8}$/.test(scope.phone)
    && /^[a-f0-9-]{36}$/i.test(scope.actorId)
}

/** Never exposes a provider reference or triggers payment. Native worker remains owner. */
function sanitizeClientResult(action: ClientCommand, raw: unknown): Record<string, unknown> {
  const d=record(raw)
  const fail={state:action.action==='execute'?'uncertain':'unavailable'}
  if (!d) return fail
  if (['disabled','authentication_required','not_eligible','price_changed','invalid_ticket','confirmation_required','uncertain','unavailable','expired'].includes(String(d.state))) return {state:d.state}
  if (action.action==='prepare' && d.state==='prepared' && typeof d.ticket==='string' && /^[A-Za-z0-9_.=-]{32,4096}$/.test(d.ticket)
    && d.expires_in===180 && d.amount_minor===action.args.expected_amount_minor && typeof d.service_title==='string' && d.service_title.length<=200)
    return {state:'prepared',ticket:d.ticket,expires_in:180,amount_minor:d.amount_minor,service_title:d.service_title,...action.args}
  if (action.action==='execute' && d.state==='created' && int(d.booking_id) && d.approval==='pending' && d.payment==='unpaid' && d.has_reference===false && int(d.amount_minor))
    return {state:'created',booking_id:d.booking_id,approval:'pending',payment:'unpaid',amount_minor:d.amount_minor,has_reference:false}
  if (action.action==='payment_status' && d.state==='found' && d.booking_id===action.args.booking_id && ['pending','approved','rejected','expired'].includes(String(d.approval)) && ['unpaid','paid'].includes(String(d.payment)) && int(d.amount_minor,0) && typeof d.has_reference==='boolean') {
    if ((d.has_reference||d.payment==='paid') && (d.approval!=='approved'||d.amount_minor<=0)) return fail
    return {state:'found',booking_id:d.booking_id,approval:d.approval,payment:d.payment,amount_minor:d.amount_minor,has_reference:d.has_reference}
  }
  return fail
}

async function commandClientBooking(scope: Scope, command: ClientCommand): Promise<Record<string,unknown>> {
  if (!clientBookingEnabled(scope)) return {state:'disabled'}
  const requestId=randomBytes(16).toString('hex'), timestamp=Math.floor(Date.now()/1000).toString()
  const body=JSON.stringify({version:1,request_id:requestId,workspace_id:scope.accountId,actor_id:scope.actorId,phone_number_id:scope.phoneNumberId,phone:scope.phone,action:command.action,args:command.args})
  const signature=createHmac('sha256',process.env.KIESSE_CRM_CLIENT_BOOKING_SECRET!).update('kiesse-client-booking-v1.'+timestamp+'.'+body).digest('hex')
  try {
    const r=await fetch('https://mbanji.ao/api/kiesse/crm/business/client-booking',{method:'POST',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000),headers:{'Content-Type':'application/json','X-Kiesse-Timestamp':timestamp,'X-Kiesse-Signature':signature},body})
    const d=await r.json()
    if (r.ok && d?.version===1 && d.request_id===requestId) return sanitizeClientResult(command,d.result)
  } catch { /* A transport timeout after a write is uncertain, never retried by the CRM. */ }
  return {state:command.action==='execute'?'uncertain':'unavailable'}
}

const headers = { 'Cache-Control':'no-store' }
const reply = (data: Record<string,unknown>,status=200) => NextResponse.json(data,{status,headers})
async function scope(): Promise<Scope|null> {
  const {supabase,accountId,userId}=await requireRole('admin')
  const phoneNumberId=process.env.KIESSE_CRM_CLIENT_BOOKING_PHONE_NUMBER_ID??''
  const phone=process.env.KIESSE_CRM_CLIENT_BOOKING_PILOT_PHONE??''
  const s={accountId,actorId:userId,phoneNumberId,phone}
  const mirror=mirrorConfig()
  if (!mirror||mirror.accountId!==accountId||!mirror.phoneNumberIds.includes(phoneNumberId)||!clientBookingEnabled(s)) return null
  const {data:profile,error}=await supabase.from('kiesse_agent_profiles').select('phone').eq('account_id',accountId).eq('profile_key','clientes').eq('mode','test').maybeSingle()
  if (error||!profile||profile.phone.replace(/\D/g,'')!=='244976098501') return null
  const {data:channel,error:channelError}=await supabaseAdmin().from('kiesse_mirror_accounts').select('channel_label,enabled').eq('account_id',accountId).eq('phone_number_id',phoneNumberId).maybeSingle()
  if (channelError||!channel?.enabled||channel.channel_label.toLowerCase()!=='clientes 501') return null
  return s
}
export async function GET() {
  try {return reply({enabled:!!(await scope()),mode:'pilot',payment_owner:'mbanji'})} catch(err) {return toErrorResponse(err)}
}
export async function POST(request:Request) {
  try {
    if (request.headers.get('origin')!=='https://crm.mbanji.ao') return reply({state:'not_allowed'},403)
    const s=await scope()
    if (!s) return reply({state:'disabled'},503)
    const limit=checkRateLimit('kiesse-client-booking:'+s.accountId,{limit:5,windowMs:60_000})
    if (!limit.success) return rateLimitResponse(limit)
    const raw=await request.text()
    if (raw.length>8192) return reply({state:'invalid'},400)
    let parsed:unknown
    try {parsed=JSON.parse(raw)} catch {return reply({state:'invalid'},400)}
    const cmd=parseClientCommand(parsed)
    if (!cmd) return reply({state:'invalid'},400)
    return reply(await commandClientBooking(s,cmd))
  } catch(err) {return toErrorResponse(err)}
}
