import { createHmac } from 'node:crypto'
import { beforeEach,afterEach,describe,it,expect,vi } from 'vitest'
const rpc=vi.hoisted(()=>vi.fn())
vi.mock('@/lib/ai/admin-client',()=>({supabaseAdmin:()=>({rpc})}))
import {POST} from './route'
const secret='only-test-secret-not-a-real-credential'
const account='00000000-0000-4000-8000-000000000001'
const event={schema_version:1,event_type:'customer_directory',mbanji_user_id:7,revision:1,name:'Pilot',
  phone_e164:'+244900000001',email:'pilot@example.invalid',account_status:'active',phone_verified:true}
function req(p:unknown=event,sign=true,ts=String(Math.floor(Date.now()/1000))){
  const body=JSON.stringify(p)
  const sig=createHmac('sha256',secret).update('kiesse-native-mirror-v1.'+ts+'.').update(body).digest('hex')
  return new Request('http://localhost/api/kiesse/customer-directory/sync',{method:'POST',body,headers:{
    'x-kiesse-timestamp':ts,'x-kiesse-signature':sign?sig:'0'.repeat(64)}})
}
describe('customer sync preview safeguards',()=>{
  beforeEach(()=>{
    for(const [key,val] of Object.entries({KIESSE_MIRROR_ENABLED:'true',KIESSE_MIRROR_SECRET:secret,
      KIESSE_MIRROR_ACCOUNT_ID:account,KIESSE_MIRROR_PHONE_NUMBER_IDS:'12345678',
      KIESSE_CUSTOMER_DIRECTORY_ENABLED:'true',KIESSE_CUSTOMER_DIRECTORY_PILOT_ID:'7'}))vi.stubEnv(key,val)
    rpc.mockReset().mockResolvedValue({data:{result:'applied',revision:1},error:null})
  })
  afterEach(()=>vi.unstubAllEnvs())
  it('off by default',async()=>{
    vi.stubEnv('KIESSE_CUSTOMER_DIRECTORY_ENABLED','false')
    expect((await POST(req())).status).toBe(404);expect(rpc).not.toHaveBeenCalled()
  })
  it('blocks other clients',async()=>{
    expect((await POST(req({...event,mbanji_user_id:8}))).status).toBe(403);expect(rpc).not.toHaveBeenCalled()
  })
  it('requires valid fresh HMAC',async()=>{
    expect((await POST(req(event,false))).status).toBe(401)
    expect((await POST(req(event,true,String(Math.floor(Date.now()/1000)-301)))).status).toBe(401)
    expect(rpc).not.toHaveBeenCalled()
  })
  it('rejects tenant and roles',async()=>{
    expect((await POST(req({...event,account_id:'other'}))).status).toBe(422)
    expect((await POST(req({...event,role:'admin'}))).status).toBe(422)
    expect(rpc).not.toHaveBeenCalled()
  })
  it('invokes only commercial projection RPC with fixed tenant',async()=>{
    expect((await POST(req())).status).toBe(200)
    expect(rpc).toHaveBeenCalledExactlyOnceWith('sync_kiesse_customer_directory',{
      p_account_id:account,p_mbanji_user_id:7,p_revision:1,p_name:'Pilot',p_phone_e164:event.phone_e164,
      p_email:event.email,p_account_status:'active',p_phone_verified:true})
  })
  it('surfaces conflicts and outages',async()=>{
    for(const result of ['revision_conflict','phone_conflict','contact_conflict']){
      rpc.mockResolvedValueOnce({data:{result},error:null})
      expect((await POST(req())).status).toBe(409)
    }
    rpc.mockResolvedValueOnce({data:null,error:{code:'unavailable'}})
    expect((await POST(req())).status).toBe(503)
  })
})
