// Isolated PGlite fixture. Run with @electric-sql/pglite@0.6.3 installed locally.
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const db=new PGlite()
const account='00000000-0000-4000-8000-000000000001',u='00000000-0000-4000-8000-000000000002',other='00000000-0000-4000-8000-000000000003'
await db.exec(`
create role anon; create role authenticated; create role service_role;
create table accounts(id uuid primary key, owner_user_id uuid not null);
create table kiesse_mirror_accounts(account_id uuid, enabled boolean, channel_label text);
create table whatsapp_config(account_id uuid);
create table pipelines(id uuid primary key default gen_random_uuid(), account_id uuid, name text);
create table pipeline_stages(id uuid primary key default gen_random_uuid(), pipeline_id uuid, name text);
create table contacts(id uuid primary key default gen_random_uuid(), account_id uuid, user_id uuid, phone text,
 phone_normalized text generated always as (substring(phone from 2)) stored);
create unique index on contacts(account_id,phone_normalized) where phone_normalized <> '';
create table deals(id uuid primary key default gen_random_uuid(), account_id uuid, user_id uuid, pipeline_id uuid,
 stage_id uuid, contact_id uuid,title text,value numeric,currency text,status text,notes text);
create table tags(id uuid primary key default gen_random_uuid(), account_id uuid, name text);
create table automations(id uuid primary key default gen_random_uuid(), account_id uuid,name text,trigger_type text,trigger_config jsonb,is_active boolean);
insert into accounts values ('${account}','${u}'),('${other}','${u}');
insert into kiesse_mirror_accounts values ('${account}',true,'Clientes 501'),('${account}',true,'Parceiros 050');
insert into pipelines(account_id,name) values ('${account}','Kiesse Clientes — Reservas'),('${account}','Kiesse Parceiros — Operações');
insert into pipeline_stages(pipeline_id,name) select id,unnest(array[
'Aguarda confirmação do parceiro','Aprovada — aguarda pagamento','Paga — reserva confirmada','Recusada ou expirada'])
from pipelines where name='Kiesse Clientes — Reservas';
insert into pipeline_stages(pipeline_id,name) select id,unnest(array['Aguarda decisão','Disponibilidade aprovada','Disponibilidade recusada'])
from pipelines where name='Kiesse Parceiros — Operações';
insert into tags(account_id,name) select a.id,t.name from accounts a cross join (values
('Aprovação Pendente'),('Aguarda Multicaixa'),('Pago'),('Recusada/Expirada')) t(name);
insert into automations(account_id,name,trigger_type,trigger_config,is_active)
select t.account_id,n.name,'tag_added',jsonb_build_object('tag_id',t.id),false
from tags t join (values
('Aprovação Pendente','Kiesse — Nova reserva pendente (alerta parceiro)'),
('Aprovação Pendente','Kiesse — Alerta SLA aprovação parceiro'),
('Aguarda Multicaixa','Kiesse — Reserva aprovada (resumo e referência Multicaixa)'),
('Pago','Kiesse — Pagamento Multicaixa confirmado'),
('Recusada/Expirada','Kiesse — Reserva recusada ou expirada')) n(tag,name) on n.tag=t.name;
insert into automations(account_id,name,trigger_type,trigger_config,is_active)
select account_id,name,trigger_type,trigger_config,true from automations where account_id='${account}';
`)
await db.exec(readFileSync(new URL('../supabase/migrations/075_kiesse_booking_sync.sql',import.meta.url),'utf8'))
const snap=async (id,role,rev,approval='pending',payment='unpaid',ref=false,test=true,amount=100000,fp=null)=>{
 let r=await db.query("select sync_kiesse_booking($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)->>'state' as state",
 [account,id,role,test,rev,fp??String(rev).padStart(64,'0'),'+244900000001',approval,payment,amount,ref])
 return r.rows[0].state
}
assert.equal(await snap(1,'clientes',1),'synced')
await db.exec(readFileSync(new URL('../supabase/migrations/077_kiesse_booking_automation_shadow.sql',import.meta.url),'utf8'))
const rows=async(id,role)=> (await db.query("select event_type,cardinality(candidate_automation_ids) as candidates,dispatch_status from kiesse_booking_automation_events where booking_id=$1 and role=$2 order by event_type",[id,role])).rows
let n=0
async function test(name,f){await f();console.log('PASS',++n,name)}
await test('existing projection baselines without historical event',async()=>{await snap(1,'clientes',2,'approved','unpaid',true);assert.equal((await rows(1,'clientes')).length,0)})
await test('partner pending matches 2 drafts, excludes active and other tenant',async()=>{await snap(2,'parceiros',1);assert.deepEqual(await rows(2,'parceiros'),[{event_type:'booking.pending',candidates:2,dispatch_status:'shadow'}])})
await test('client same booking has separate event, no duplicate candidates',async()=>{await snap(2,'clientes',1);assert.deepEqual(await rows(2,'clientes'),[{event_type:'booking.pending',candidates:0,dispatch_status:'shadow'}])})
await test('same revision replay',async()=>{assert.equal(await snap(2,'clientes',1),'duplicate');assert.equal((await rows(2,'clientes')).length,1)})
await test('revision conflict',async()=>{assert.equal(await snap(2,'clientes',1,'pending','unpaid',false,true,100000,'f'.repeat(64)),'conflict');assert.equal((await rows(2,'clientes')).length,1)})
await test('approval and reference capture distinct events',async()=>{await snap(2,'clientes',2,'approved','unpaid',true);assert.deepEqual((await rows(2,'clientes')).map(r=>[r.event_type,r.candidates]),[['booking.approved',0],['booking.pending',0],['payment.reference_created',1]])})
await test('same state new revision has no extra receipt',async()=>{await snap(2,'clientes',3,'approved','unpaid',true);assert.equal((await rows(2,'clientes')).length,3)})
await test('stale revision blocked',async()=>{assert.equal(await snap(2,'clientes',1),'stale');assert.equal((await rows(2,'clientes')).length,3)})
await test('payment paid and replay one event',async()=>{await snap(2,'clientes',4,'approved','paid',true);await snap(2,'clientes',5,'approved','paid',true);assert.deepEqual((await rows(2,'clientes')).filter(r=>r.event_type==='payment.paid'),[{event_type:'payment.paid',candidates:1,dispatch_status:'shadow'}])})
await test('rejected event only, no reference',async()=>{await snap(3,'clientes',1);await snap(3,'clientes',2,'rejected');assert.deepEqual((await rows(3,'clientes')).map(r=>[r.event_type,r.candidates]),[['booking.pending',0],['booking.rejected',1]])})
await test('expired event only',async()=>{await snap(4,'clientes',1);await snap(4,'clientes',2,'expired');assert.deepEqual((await rows(4,'clientes')).map(r=>r.event_type),['booking.expired','booking.pending'])})
await test('invalid pending reference blocked atomically',async()=>{await assert.rejects(snap(5,'clientes',1,'pending','unpaid',true));assert.equal((await rows(5,'clientes')).length,0)})
await test('production snapshots create no shadow receipts',async()=>{await snap(6,'clientes',1,'pending','unpaid',false,false);await snap(6,'clientes',2,'approved','unpaid',true,false);assert.equal((await rows(6,'clientes')).length,0)})
await test('new historical paid baseline has no event',async()=>{await snap(7,'clientes',1,'approved','paid',true);assert.equal((await rows(7,'clientes')).length,0)})
await test('new booking on same contact remains independent',async()=>{await snap(8,'parceiros',1);assert.equal((await rows(8,'parceiros'))[0].candidates,2)})
await test('rollback projection and receipt together',async()=>{await db.exec('begin');await snap(9,'parceiros',1);await db.exec('rollback');assert.equal((await rows(9,'parceiros')).length,0)})
await test('grants keep receipts private and immutable',async()=>{let r=await db.query("select has_table_privilege('authenticated','kiesse_booking_automation_events','select') as user_read,has_table_privilege('service_role','kiesse_booking_automation_events','update') as svc_update,has_table_privilege('service_role','kiesse_booking_automation_events','select') as svc_read");assert.deepEqual(r.rows[0],{user_read:false,svc_update:false,svc_read:true})})
await test('no draft activation or tag changes',async()=>{let r=await db.query("select count(*)::int as count from automations where is_active");assert.equal(r.rows[0].count,5)})
await test('terminal event suppresses a new notification cycle',async()=>{await snap(3,'clientes',3,'pending');await snap(3,'clientes',4,'approved','paid',true);assert.deepEqual((await rows(3,'clientes')).map(r=>r.event_type),['booking.pending','booking.rejected'])})
await test('approve both projections once with no duplicate cards or sends',async()=>{
  for (const role of ['clientes','parceiros']) {
    assert.equal(await snap(1001,role,1),'synced')
    assert.equal(await snap(1001,role,2,'approved','unpaid',true),'synced')
    assert.equal(await snap(1001,role,2,'approved','unpaid',true),'duplicate')
  }
  const result=await db.query("select p.role,s.name,d.value::int as value from kiesse_booking_projection p join deals d on d.id=p.deal_id join pipeline_stages s on s.id=d.stage_id where booking_id=1001 order by p.role")
  assert.deepEqual(result.rows,[{role:'clientes',name:'Aprovada — aguarda pagamento',value:0},{role:'parceiros',name:'Disponibilidade aprovada',value:0}])
  for (const role of ['clientes','parceiros']) assert.ok((await rows(1001,role)).every(r=>r.dispatch_status==='shadow'))
})
await test('reject both projections once without payment reference or duplicate cards',async()=>{
  for (const role of ['clientes','parceiros']) {
    assert.equal(await snap(1002,role,1),'synced')
    assert.equal(await snap(1002,role,2,'rejected'),'synced')
    assert.equal(await snap(1002,role,2,'rejected'),'duplicate')
    assert.deepEqual((await rows(1002,role)).map(r=>r.event_type),['booking.pending','booking.rejected'])
  }
  const result=await db.query("select p.role,s.name,d.value::int as value from kiesse_booking_projection p join deals d on d.id=p.deal_id join pipeline_stages s on s.id=d.stage_id where booking_id=1002 order by p.role")
  assert.deepEqual(result.rows,[{role:'clientes',name:'Recusada ou expirada',value:0},{role:'parceiros',name:'Disponibilidade recusada',value:0}])
})
await db.close()
console.log(n+' tests passed')
