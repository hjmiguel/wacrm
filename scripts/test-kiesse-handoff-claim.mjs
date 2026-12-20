// Disposable in-memory Postgres; no remote connection, credentials, or messages.
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const db = new PGlite()
const conversation='00000000-0000-4000-8000-000000000001'
const actor='00000000-0000-4000-8000-000000000002'
const op=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0')
await db.exec(`
create role anon; create role authenticated; create role service_role;
create schema auth; create table auth.users(id uuid primary key);
create table conversations(id uuid primary key);
insert into auth.users values ('${actor}');
insert into conversations values ('${conversation}');
`)
await db.exec(readFileSync(new URL('../supabase/migrations/081_kiesse_channel_handoff.sql',import.meta.url),'utf8'))
const claim=async(channel,n)=>(await db.query('select claim_kiesse_channel_handoff($1,$2,$3,$4) as claimed',[conversation,channel,op(n),actor])).rows[0].claimed
const complete=async(channel,n,paused)=>(await db.query("update kiesse_channel_handoffs set paused=$4,sync_status='confirmed' where conversation_id=$1 and channel=$2 and operation_id=$3 returning channel",[conversation,channel,op(n),paused])).rows.length
const state=async()=>(await db.query('select channel,paused,sync_status from kiesse_channel_handoffs order by channel')).rows
assert.equal(await claim('parceiros',3),true)
assert.equal(await claim('parceiros',4),false)
assert.equal(await claim('clientes',5),true)
assert.equal(await complete('parceiros',3,true),1)
assert.equal(await complete('clientes',5,false),1)
assert.deepEqual(await state(),[{channel:'clientes',paused:false,sync_status:'confirmed'},{channel:'parceiros',paused:true,sync_status:'confirmed'}])
console.log('PASS claim isolates channels and prevents competing pending operation')
assert.equal(await claim('parceiros',6),true)
assert.equal(await complete('parceiros',3,false),0)
assert.equal(await complete('parceiros',6,false),1)
assert.deepEqual(await state(),[{channel:'clientes',paused:false,sync_status:'confirmed'},{channel:'parceiros',paused:false,sync_status:'confirmed'}])
console.log('PASS resume affects only requested channel and stale operation cannot overwrite')
await assert.rejects(claim('all',7))
console.log('PASS global scope rejected')
await db.exec("update kiesse_channel_handoffs set sync_status='uncertain' where channel='parceiros'")
assert.equal(await claim('parceiros',8),true)
assert.equal(await complete('parceiros',6,true),0)
assert.equal(await complete('parceiros',8,true),1)
console.log('PASS uncertain operation can be reconciled explicitly and stale write fails')
await db.close()
