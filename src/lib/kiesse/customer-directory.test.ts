import { describe,it,expect } from 'vitest'
import { parseCustomerDirectoryEvent,customerPilotAllows } from './customer-directory'
const base={schema_version:1,event_type:'customer_directory',mbanji_user_id:7,revision:1,
  name:'Ana Manuel',phone_e164:'+244900000001',email:'ana@example.invalid',account_status:'active',phone_verified:true}
const parse=(p:unknown)=>parseCustomerDirectoryEvent(JSON.stringify(p))
describe('customer directory pilot',()=>{
  it('accepts a verified canonical customer',()=>expect(parse(base)).toEqual(base))
  it('accepts pending without verified phone',()=>expect(parse({...base,account_status:'pending',phone_verified:false,phone_e164:null})).not.toBeNull())
  it('accepts revocation',()=>expect(parse({...base,account_status:'revoked',phone_verified:false,phone_e164:null})).not.toBeNull())
  for (const [title,patch] of Object.entries({
    'tenant override':{account_id:'elsewhere'},'permission injection':{role:'admin'},
    'partner payload':{event_type:'partner_directory'},'unknown status':{account_status:'approved'},
    'bad number':{phone_e164:'900000001'},'missing verified number':{phone_e164:null},
    'nonboolean verification':{phone_verified:'true'},'invalid id':{mbanji_user_id:0},
    'old revision':{revision:0},'blank name':{name:' '},'control chars':{name:'a\nb'},
    'malformed email':{email:'invalid'},'unsafe revision':{revision:9007199254740992},
  })) it('rejects '+title,()=>expect(parse({...base,...patch})).toBeNull())
  it('fails closed outside exact pilot',()=>{
    const event=parse(base)!
    for(const id of [undefined,'','all','07','8']) expect(customerPilotAllows(event,id)).toBe(false)
    expect(customerPilotAllows(event,'7')).toBe(true)
  })
})
