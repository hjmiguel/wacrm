import assert from 'node:assert/strict'
import { test } from 'vitest'
import { createHmac } from 'node:crypto'
import { parseBookingSnapshot as parse, verifyBookingSignature as verify, snapshotFingerprint as fp } from './booking-sync'
const sample={version:1,booking_id:999999999,role:'clientes',test_mode:true,revision:1,phone:'+244900000001',approval:'pending',payment:'unpaid',amount_minor:100000,has_reference:false}
const enc=(obj:unknown)=>Buffer.from(JSON.stringify(obj))
const current=Date.now(), ts=String(Math.floor(current/1000)), secret='x'.repeat(40)
const sig=(body:Buffer,t=ts)=>createHmac('sha256',secret).update('kiesse-booking-v1.'+t+'.').update(body).digest('hex')
const b=enc(sample), s=sig(b)
const tests=[
['positive pending',()=>assert.ok(parse(b))],
['approved positive',()=>assert.ok(parse(enc({...sample,approval:'approved',has_reference:true})))],
['paid approved',()=>assert.ok(parse(enc({...sample,approval:'approved',payment:'paid',has_reference:true})))],
['reference before approval',()=>assert.equal(parse(enc({...sample,has_reference:true})),null)],
['paid before approval',()=>assert.equal(parse(enc({...sample,payment:'paid'})),null)],
['rejected reference',()=>assert.equal(parse(enc({...sample,approval:'rejected',has_reference:true})),null)],
['zero amount reference',()=>assert.equal(parse(enc({...sample,approval:'approved',amount_minor:0,has_reference:true})),null)],
['negative amount',()=>assert.equal(parse(enc({...sample,amount_minor:-1})),null)],
['wrong currency field',()=>assert.equal(parse(enc({...sample,currency:'USD'})),null)],
['invalid revision',()=>assert.equal(parse(enc({...sample,revision:0})),null)],
['invalid phone',()=>assert.equal(parse(enc({...sample,phone:'123'})),null)],
['bad role',()=>assert.equal(parse(enc({...sample,role:'admin'})),null)],
['valid HMAC',()=>assert.ok(verify(b,ts,s,secret,current))],
['modified body',()=>assert.equal(verify(enc({...sample,amount_minor:200000}),ts,s,secret,current),false)],
['expired signature',()=>{const t=String(Number(ts)-301);assert.equal(verify(b,t,sig(b,t),secret,current),false)}],
['oversize',()=>assert.equal(parse(Buffer.alloc(8193)),null)],
['stable fingerprint',()=>assert.equal(fp(parse(b)!),fp(parse(enc(Object.fromEntries(Object.entries(sample).reverse())))!))],
['different revision fingerprint',()=>assert.notEqual(fp(parse(b)!),fp(parse(enc({...sample,revision:2}))!))]
] as const
for(const [name,run] of tests) test(name,run)
