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

await db.exec(readFileSync(new URL('../supabase/migrations/078_kiesse_reminder_shadow.sql',import.meta.url),'utf8'))
const reminder=async(id,role)=> (await db.query('select kind,status,due_at,expires_at from kiesse_booking_reminders where booking_id=$1 and role=$2',[id,role])).rows
const tick=async()=> (await db.query('select tick_kiesse_shadow_reminders() as n')).rows[0].n
const due=async(id,expired=false)=>db.query("update kiesse_booking_reminders set due_at=now()-interval '2 hours',expires_at=now()+($2::int*interval '1 hour') where booking_id=$1",[id,expired?-1:1])
await test('no historical schedule',async()=>assert.equal((await reminder(1,'clientes')).length,0))
await test('partner creates exactly one 2 hour SLA',async()=>{await snap(12,'parceiros',1);await snap(12,'parceiros',1);await snap(12,'parceiros',2);const r=await reminder(12,'parceiros');assert.equal(r.length,1);assert.equal(r[0].status,'scheduled');assert.equal((new Date(r[0].expires_at)-new Date(r[0].due_at))/3600000,22)})
await test('early tick does nothing',async()=>assert.equal(await tick(),0))
await test('due tick is idempotent',async()=>{await due(12);assert.equal(await tick(),1);assert.equal(await tick(),0);assert.equal((await reminder(12,'parceiros'))[0].status,'shadow_due')})
await test('approval cancels pending reminder before due',async()=>{await snap(13,'parceiros',1);await snap(13,'parceiros',2,'approved');assert.equal((await reminder(13,'parceiros'))[0].status,'cancelled')})
await test('approval cancels due intent and regression does not revive',async()=>{await snap(12,'parceiros',3,'approved');await snap(12,'parceiros',4,'pending');assert.equal((await reminder(12,'parceiros'))[0].status,'cancelled')})
await test('client payment only after reference',async()=>{await snap(14,'clientes',1);await snap(14,'clientes',2,'approved');assert.equal((await reminder(14,'clientes')).length,0);await snap(14,'clientes',3,'approved','unpaid',true);let r=await reminder(14,'clientes');assert.equal(r.length,1);assert.equal((new Date(r[0].expires_at)-new Date(r[0].due_at))/3600000,18)})
await test('paid cancels payment reminder',async()=>{await snap(14,'clientes',4,'approved','paid',true);assert.equal((await reminder(14,'clientes'))[0].status,'cancelled')})
await test('reference and paid in same event do not schedule',async()=>{await snap(15,'clientes',1);await snap(15,'clientes',2,'approved','paid',true);assert.equal((await reminder(15,'clientes')).length,0)})
await test('expired intent not sent late',async()=>{await snap(16,'parceiros',1);await due(16,true);assert.equal(await tick(),1);assert.equal((await reminder(16,'parceiros'))[0].status,'expired')})
await test('production never scheduled',async()=>{await snap(17,'parceiros',1,'pending','unpaid',false,false);assert.equal((await reminder(17,'parceiros')).length,0)})
await test('separate reservations on same contact',async()=>{await snap(18,'parceiros',1);await snap(19,'parceiros',1);await snap(18,'parceiros',2,'rejected');assert.equal((await reminder(19,'parceiros'))[0].status,'scheduled')})
await test('disabled channel cancels due intent',async()=>{await due(19);await db.exec("update kiesse_mirror_accounts set enabled=false where channel_label='Parceiros 050'");assert.equal(await tick(),1);assert.equal((await reminder(19,'parceiros'))[0].status,'cancelled')})
await test('anonymous/authenticated cannot tick or read',async()=>{const r=await db.query("select has_function_privilege('authenticated','tick_kiesse_shadow_reminders()','execute') f,has_table_privilege('anon','kiesse_booking_reminders','select') t");assert.deepEqual(r.rows[0],{f:false,t:false})})
await db.close();console.log(n+' reminder tests passed')
