-- ONLY run in a verified empty preview database, never main.
-- 21 Dec 2026: 083/084/085 applied, RLS active, no prod data.
-- First fixture regression and inverse conflict: PASS. Fixtures rolled back.
begin;
insert into auth.users(id,email,raw_user_meta_data) values ('f0000000-0000-4000-8000-000000000001','kiesse-pilot@example.invalid','{"full_name":"Kiesse SQL fixture"}'::jsonb);
set local role service_role;
do $$
declare a uuid; r jsonb; c uuid; n int;
begin
select id into a from public.accounts where owner_user_id='f0000000-0000-4000-8000-000000000001';
if a is null then raise exception 'fixture missing'; end if;
r:=public.sync_kiesse_customer_directory(a,900001,1,'Cliente Teste','+12025550123',null,'pending',false);
if r->>'result' <> 'applied' or r->>'contact_id' is not null then raise exception 'pending failed %',r; end if;
r:=public.sync_kiesse_customer_directory(a,900001,2,'Cliente Teste','+12025550123',null,'active',true);
if r->>'result' <> 'applied' or r->>'contact_id' is null then raise exception 'active failed %',r; end if;
c:=(r->>'contact_id')::uuid;
r:=public.sync_kiesse_customer_directory(a,900001,2,'Cliente Teste','+12025550123',null,'active',true);
if r->>'result' <> 'duplicate' or (r->>'contact_id')::uuid<>c then raise exception 'duplicate failed %',r; end if;
r:=public.sync_kiesse_customer_directory(a,900001,1,'Cliente Teste','+12025550123',null,'pending',false);
if r->>'result'<>'stale' then raise exception 'stale failed %',r; end if;
r:=public.sync_kiesse_customer_directory(a,900001,2,'Outro Nome','+12025550123',null,'active',true);
if r->>'result'<>'revision_conflict' then raise exception 'revision conflict failed %',r; end if;
r:=public.sync_kiesse_customer_directory(a,900002,1,'Outro Cliente','+12025550123',null,'active',true);
if r->>'result'<>'phone_conflict' then raise exception 'phone conflict failed %',r; end if;
select count(*) into n from public.contacts where account_id=a;
if n<>1 then raise exception 'duplicate contact count %',n; end if;
r:=public.sync_kiesse_customer_directory(a,900001,3,'Cliente Teste','+12025550123',null,'revoked',true);
if r->>'result'<>'applied' or r->>'contact_id' is not null then raise exception 'revoked failed %',r; end if;
r:=public.sync_kiesse_customer_directory(a,900002,2,'Outro Cliente','+12025550123',null,'active',true);
if r->>'result'<>'contact_conflict' then raise exception 'historical contact conflict failed %',r; end if;
r:=public.sync_kiesse_partner_directory(a,900003,1,'Parceiro Teste','+12025550124',null,'active');
if r->>'result'<>'applied' then raise exception 'partner failed %',r; end if;
r:=public.sync_kiesse_customer_directory(a,900004,1,'Outro Cliente','+12025550124',null,'active',true);
if r->>'result'<>'phone_conflict' then raise exception 'partner collision failed %',r; end if;
end $$;
rollback;
select 'PASS: 11 asserts; fixture rolled back' as result;

begin;
insert into auth.users(id,email,raw_user_meta_data) values ('f0000000-0000-4000-8000-000000000002','kiesse-reverse@example.invalid','{"full_name":"Kiesse reverse fixture"}'::jsonb);
set local role service_role;
do $$
declare a uuid; r jsonb;
begin
select id into a from public.accounts where owner_user_id='f0000000-0000-4000-8000-000000000002';
r:=public.sync_kiesse_customer_directory(a,900010,1,'Cliente Teste','+12025550125',null,'active',true);
if r->>'result' is distinct from 'applied' then raise exception 'fixture failed %',r; end if;
r:=public.sync_kiesse_partner_directory(a,900011,1,'Parceiro Diferente','+12025550125',null,'active');
if r->>'result' is distinct from 'phone_conflict' then raise exception 'reverse collision not blocked: %',r; end if;
end $$;
rollback;
select 'PASS reverse conflict' as result;
