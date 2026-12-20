import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { syncHandoffToMbanji, channelFromMirrorLabel, getMirrorHandoffChannels, isKiesseChannel, pauseContactConversationsOnHandoffTag } from '../src/lib/kiesse/handoff.ts';

const secret = 'fixture-only-secret';
const phone = '+1 202 555 0123';
function env() {
  process.env.KIESSE_HANDOFF_SYNC_URL='https://mbanji.invalid/api/kiesse/handoff';
  process.env.KIESSE_HANDOFF_SYNC_SECRET=secret;
}
function fakeDB(data, error = null) {
  return {from(table) {
    assert.equal(table,'kiesse_mirror_accounts');
    return {select(){return this},eq(key,value){assert.equal(key,'account_id');assert.equal(value,'workspace-pilot');return Promise.resolve({data,error})}};
  }};
}
test('labels identify exact channels only',()=>{
  assert.equal(channelFromMirrorLabel('Clientes 501'),'clientes');
  assert.equal(channelFromMirrorLabel('Parceiros 050'),'parceiros');
  assert.equal(channelFromMirrorLabel('Clientes'),null);
});
test('reject global and missing scope without network', async()=>{
  env();
  for (const channel of ['all',undefined,'foo']) {
    assert.equal(isKiesseChannel(channel),false);
    const r = await syncHandoffToMbanji({phone,paused:true,conversationId:'pilot',channel},()=>assert.fail('unexpected fetch'));
    assert.equal(r.error,'invalid_channel');
  }
});
test('mirrored account resolves each channel distinctly',async()=>{
  assert.deepEqual(await getMirrorHandoffChannels(fakeDB([{channel_label:'Clientes 501',enabled:true},{channel_label:'Parceiros 050',enabled:true}]),'workspace-pilot'),{mirrored:true,channels:['clientes','parceiros']});
});
test('disabled channel remains a mirror account, not a sender',async()=>{
  assert.deepEqual(await getMirrorHandoffChannels(fakeDB([{channel_label:'Clientes 501',enabled:false}]),'workspace-pilot'),{mirrored:true,channels:[]});
});
test('non-mirror account preserves normal CRM behaviour',async()=>{
  assert.deepEqual(await getMirrorHandoffChannels(fakeDB([]),'workspace-pilot'),{mirrored:false,channels:[]});
});
test('scope lookup failure fails closed',async()=>{
  await assert.rejects(getMirrorHandoffChannels(fakeDB(null,{message:'db unavailable'}),'workspace-pilot'),/mirror_scope_unavailable/);
});
test('contact-wide tag cannot pause both mirrored channels',async()=>{
  const db={from(table){assert.equal(table,'tags');return {select(){return this},eq(){return this},maybeSingle(){return Promise.resolve({data:{id:'tag',name:'human_handoff'}})}}}};
  assert.deepEqual(await pauseContactConversationsOnHandoffTag(db,{accountId:'workspace-pilot',contactId:'contact',tagId:'tag',scopeDb:fakeDB([{channel_label:'Parceiros 050',enabled:true}])}),{pausedCount:0,matchedTag:true});
});
test('missing secret does not report confirmation or send',async()=>{
  env();delete process.env.KIESSE_HANDOFF_SYNC_SECRET;
  const r=await syncHandoffToMbanji({phone,paused:true,conversationId:'pilot',channel:'parceiros'},()=>assert.fail('unexpected fetch'));
  assert.equal(r.synced,false);
});
test('pause and resume affect only requested channel; one HMAC request per action, no WhatsApp send',async()=>{
  env();const state={clientes:false,parceiros:false};let n=0;
  const receiver=async(url,req)=>{
    n++;assert.equal(url,'https://mbanji.invalid/api/kiesse/handoff');
    const h=req.headers;assert.equal(h['X-Kiesse-Signature'],createHmac('sha256',secret).update('kiesse-handoff-v1.'+h['X-Kiesse-Timestamp']+'.'+req.body).digest('hex'));
    const body=JSON.parse(req.body);assert.equal(body.phone,'12025550123');state[body.channel]=body.paused;
    return new Response('{}',{status:200});
  };
  for (const [channel,paused,expected] of [['parceiros',true,{clientes:false,parceiros:true}],['clientes',true,{clientes:true,parceiros:true}],['parceiros',false,{clientes:true,parceiros:false}],['clientes',false,{clientes:false,parceiros:false}]]) {
    assert.equal((await syncHandoffToMbanji({phone,channel,paused,conversationId:'pilot'},receiver)).synced,true);
    assert.deepEqual(state,expected);
  }
  assert.equal(n,4);
});
test('remote 401 returns an error and never retries',async()=>{
  env();let n=0;
  const r=await syncHandoffToMbanji({phone,channel:'clientes',paused:true,conversationId:'pilot'},async()=>{n++;return new Response('',{status:401})});
  assert.equal(r.synced,false);assert.equal(n,1);
});
test('network error is uncertain and never retries',async()=>{
  env();let n=0;
  const r=await syncHandoffToMbanji({phone,channel:'parceiros',paused:true,conversationId:'pilot'},async()=>{n++;throw Error('offline')});
  assert.equal(r.synced,false);assert.equal(n,1);
});
