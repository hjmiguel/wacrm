import { createHmac } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const rpc = vi.fn()
const requireRole = vi.fn()
vi.mock('@/lib/ai/admin-client', () => ({ supabaseAdmin: () => ({ rpc }) }))
vi.mock('@/lib/auth/account', () => ({ requireRole: (...args: unknown[]) => requireRole(...args),
  toErrorResponse: () => Response.json({ error: 'unauthorized' }, { status: 401 }) }))
import { POST, GET } from './route'

const secret = 'only-test-secret-not-a-real-production-credential'
const account = '00000000-0000-4000-8000-000000000001'
const event = { schema_version:1, mbanji_user_id:7, revision:1, name:'Pilot',
  phone_e164:'+244900000001', email:'pilot@example.invalid', approval_status:'active' }
function request(p: unknown = event, sign = true, timestamp = String(Math.floor(Date.now()/1000))) {
  const body = JSON.stringify(p)
  const signature = createHmac('sha256', secret).update('kiesse-native-mirror-v1.'+timestamp+'.').update(body).digest('hex')
  return new Request('http://localhost/api/kiesse/partner-directory/sync', { method:'POST', body,
    headers:{'x-kiesse-timestamp':timestamp,'x-kiesse-signature':sign?signature:'0'.repeat(64)} })
}
describe('partner directory sync route', () => {
  beforeEach(() => {
    vi.stubEnv('KIESSE_MIRROR_ENABLED','true')
    vi.stubEnv('KIESSE_MIRROR_SECRET',secret)
    vi.stubEnv('KIESSE_MIRROR_ACCOUNT_ID',account)
    vi.stubEnv('KIESSE_MIRROR_PHONE_NUMBER_IDS','12345678')
    vi.stubEnv('KIESSE_PARTNER_DIRECTORY_ENABLED','true')
    vi.stubEnv('KIESSE_PARTNER_DIRECTORY_PILOT_ID','7')
    rpc.mockReset().mockResolvedValue({ data:{result:'applied', revision:1}, error:null })
    requireRole.mockReset()
  })
  afterEach(() => vi.unstubAllEnvs())
  it('fails closed with flag disabled', async () => {
    vi.stubEnv('KIESSE_PARTNER_DIRECTORY_ENABLED','false')
    expect((await POST(request())).status).toBe(404)
    expect(rpc).not.toHaveBeenCalled()
  })
  it('rejects invalid and expired signatures', async () => {
    expect((await POST(request(event,false))).status).toBe(401)
    expect((await POST(request(event,true,String(Math.floor(Date.now()/1000)-301)))).status).toBe(401)
    expect(rpc).not.toHaveBeenCalled()
  })
  it('rejects access grants and tenant override', async () => {
    expect((await POST(request({...event,permissions:['admin']}))).status).toBe(422)
    expect((await POST(request({...event,account_id:'different'}))).status).toBe(422)
    expect(rpc).not.toHaveBeenCalled()
  })
  it('excludes missing configuration and outside-pilot source IDs', async () => {
    expect((await POST(request({...event,mbanji_user_id:8}))).status).toBe(403)
    vi.stubEnv('KIESSE_PARTNER_DIRECTORY_PILOT_ID','')
    expect((await POST(request())).status).toBe(403)
    expect(rpc).not.toHaveBeenCalled()
  })
  it('dispatches only to the tenant-scoped commercial RPC', async () => {
    expect((await POST(request())).status).toBe(200)
    expect(rpc).toHaveBeenCalledExactlyOnceWith('sync_kiesse_partner_directory',{
      p_account_id:account,p_mbanji_user_id:7,p_revision:1,p_name:'Pilot',
      p_phone_e164:event.phone_e164,p_email:event.email,p_approval_status:'active'})
  })
  it('reports revision/phone conflicts and outages', async () => {
    for (const result of ['revision_conflict','phone_conflict','contact_conflict']) {
      rpc.mockResolvedValueOnce({data:{result},error:null})
      expect((await POST(request())).status).toBe(409)
    }
    rpc.mockResolvedValueOnce({data:null,error:{code:'unavailable'}})
    expect((await POST(request())).status).toBe(503)
  })
  it('requires a signed-in CRM agent for read access', async () => {
    requireRole.mockRejectedValueOnce(new Error('no session'))
    expect((await GET(new Request('http://localhost/api/kiesse/partner-directory/sync'))).status).toBe(401)
    expect(requireRole).toHaveBeenCalledWith('agent')
    expect(rpc).not.toHaveBeenCalled()
  })
})
