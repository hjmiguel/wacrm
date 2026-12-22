BEGIN;

INSERT INTO auth.users (id, email) VALUES
  ('a0000000-0000-4000-8000-000000000001', 'owner-a@ci.test'),
  ('b0000000-0000-4000-8000-000000000002', 'owner-b@ci.test');

DO $$
DECLARE
  v_a UUID;
  v_b UUID;
BEGIN
  SELECT account_id INTO v_a FROM profiles WHERE user_id = 'a0000000-0000-4000-8000-000000000001';
  SELECT account_id INTO v_b FROM profiles WHERE user_id = 'b0000000-0000-4000-8000-000000000002';
  IF v_a IS NULL OR v_b IS NULL THEN
    RAISE EXCEPTION 'signup trigger did not create the two accounts';
  END IF;
  PERFORM set_config('ci.account_a', v_a::text, true);
  PERFORM set_config('ci.account_b', v_b::text, true);

  INSERT INTO contacts (id, user_id, account_id, phone)
  VALUES ('c0000000-0000-4000-8000-00000000000a', 'a0000000-0000-4000-8000-000000000001', v_a, '15550000001'),
         ('c0000000-0000-4000-8000-00000000000b', 'b0000000-0000-4000-8000-000000000002', v_b, '15550000002');
  INSERT INTO conversations (id, user_id, account_id, contact_id)
  VALUES ('d0000000-0000-4000-8000-00000000000a', 'a0000000-0000-4000-8000-000000000001', v_a, 'c0000000-0000-4000-8000-00000000000a');
  INSERT INTO messages (id, conversation_id, sender_type, content_text)
  VALUES ('e0000000-0000-4000-8000-00000000000a', 'd0000000-0000-4000-8000-00000000000a', 'customer', 'original');
  INSERT INTO whatsapp_config (user_id, account_id, phone_number_id, access_token)
  VALUES ('a0000000-0000-4000-8000-000000000001', v_a, '100000000000001', 'enc');
  INSERT INTO pipelines (id, user_id, account_id, name)
  VALUES ('f0000000-0000-4000-8000-00000000000a', 'a0000000-0000-4000-8000-000000000001', v_a, 'A pipeline'),
         ('f0000000-0000-4000-8000-00000000000b', 'b0000000-0000-4000-8000-000000000002', v_b, 'B pipeline');
  INSERT INTO pipeline_stages (id, pipeline_id, name)
  VALUES ('f1000000-0000-4000-8000-00000000000a', 'f0000000-0000-4000-8000-00000000000a', 'A stage'),
         ('f1000000-0000-4000-8000-00000000000b', 'f0000000-0000-4000-8000-00000000000b', 'B stage');

  ALTER TABLE deals DISABLE TRIGGER deals_enforce_pipeline_account;
  INSERT INTO deals (user_id, account_id, pipeline_id, stage_id, contact_id, title, value, status)
  VALUES ('b0000000-0000-4000-8000-000000000002', v_b, 'f0000000-0000-4000-8000-00000000000a',
          'f1000000-0000-4000-8000-00000000000a', 'c0000000-0000-4000-8000-00000000000b', 'planted', 999999, 'open');
  ALTER TABLE deals ENABLE TRIGGER deals_enforce_pipeline_account;
END;
$$;

SELECT set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

DO $$
DECLARE
  v_count INTEGER;
  v_pipeline JSONB;
BEGIN
  INSERT INTO messages (conversation_id, sender_type, sender_id, content_text)
  VALUES ('d0000000-0000-4000-8000-00000000000a', 'agent', 'a0000000-0000-4000-8000-000000000001', 'own reply');

  BEGIN
    INSERT INTO messages (conversation_id, sender_type, content_text)
    VALUES ('d0000000-0000-4000-8000-00000000000a', 'customer', 'forged');
    RAISE EXCEPTION 'an agent inserted a customer message';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    INSERT INTO messages (conversation_id, sender_type, sender_id, content_text)
    VALUES ('d0000000-0000-4000-8000-00000000000a', 'agent', 'b0000000-0000-4000-8000-000000000002', 'impersonated');
    RAISE EXCEPTION 'an agent inserted a message as another user';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    UPDATE messages SET content_text = 'rewritten' WHERE id = 'e0000000-0000-4000-8000-00000000000a';
    RAISE EXCEPTION 'an agent rewrote a customer message';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    DELETE FROM messages WHERE id = 'e0000000-0000-4000-8000-00000000000a';
    RAISE EXCEPTION 'an agent deleted a customer message';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  UPDATE whatsapp_config SET mirror_inbound_media = true WHERE account_id = current_setting('ci.account_a')::uuid;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'an admin could not change the media retention setting';
  END IF;

  BEGIN
    UPDATE whatsapp_config SET phone_number_id = '100000000000002' WHERE account_id = current_setting('ci.account_a')::uuid;
    RAISE EXCEPTION 'an admin changed phone_number_id without Meta verification';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    INSERT INTO whatsapp_config (user_id, account_id, phone_number_id, access_token)
    VALUES ('a0000000-0000-4000-8000-000000000001', current_setting('ci.account_a')::uuid, '100000000000003', 'x');
    RAISE EXCEPTION 'an admin inserted a whatsapp_config row directly';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  v_pipeline := public.dashboard_overview(30, 'UTC') -> 'pipeline';
  IF (SELECT (s ->> 'dealCount')::int FROM jsonb_array_elements(v_pipeline -> 'stages') s
      WHERE s ->> 'id' = 'f1000000-0000-4000-8000-00000000000a') <> 0 THEN
    RAISE EXCEPTION 'another account''s deal was counted on this account''s dashboard';
  END IF;
END;
$$;

SELECT set_config('request.jwt.claims', '{"sub":"b0000000-0000-4000-8000-000000000002","role":"authenticated"}', true);

DO $$
BEGIN
  BEGIN
    INSERT INTO deals (user_id, account_id, pipeline_id, stage_id, contact_id, title, value, status)
    VALUES ('b0000000-0000-4000-8000-000000000002', current_setting('ci.account_b')::uuid,
            'f0000000-0000-4000-8000-00000000000a', 'f1000000-0000-4000-8000-00000000000a',
            'c0000000-0000-4000-8000-00000000000b', 'cross-tenant', 1, 'open');
    RAISE EXCEPTION 'a deal was created on another account''s pipeline';
  EXCEPTION WHEN check_violation THEN NULL;
  END;

  INSERT INTO deals (user_id, account_id, pipeline_id, stage_id, contact_id, title, value, status)
  VALUES ('b0000000-0000-4000-8000-000000000002', current_setting('ci.account_b')::uuid,
          'f0000000-0000-4000-8000-00000000000b', 'f1000000-0000-4000-8000-00000000000b',
          'c0000000-0000-4000-8000-00000000000b', 'own deal', 1, 'open');

  BEGIN
    UPDATE deals SET stage_id = 'f1000000-0000-4000-8000-00000000000a', pipeline_id = 'f0000000-0000-4000-8000-00000000000a'
    WHERE title = 'own deal';
    RAISE EXCEPTION 'a deal was moved onto another account''s stage';
  EXCEPTION WHEN check_violation THEN NULL;
  END;

  RAISE NOTICE 'tenant write checks passed';
END;
$$;

ROLLBACK;

-- Kiesse native mirror acceptance checks: synthetic data only, rolled back.
BEGIN;
INSERT INTO auth.users (id,email) VALUES
 ('a1000000-0000-4000-8000-000000000001','kiesse-mirror@ci.test'),
 ('a1000000-0000-4000-8000-000000000002','kiesse-direct@ci.test');

DO $$
DECLARE
 a uuid;
 b uuid;
 r jsonb;
 t timestamptz := now();
 c uuid;
BEGIN
 SELECT account_id INTO STRICT a FROM profiles WHERE user_id='a1000000-0000-4000-8000-000000000001';
 SELECT account_id INTO STRICT b FROM profiles WHERE user_id='a1000000-0000-4000-8000-000000000002';
 INSERT INTO whatsapp_config(user_id,account_id,phone_number_id,access_token)
 VALUES ('a1000000-0000-4000-8000-000000000002',b,'90000000002','synthetic');
 INSERT INTO kiesse_mirror_accounts(account_id,phone_number_id) VALUES (a,'90000000001');

 BEGIN
  -- Same phone_number_id cannot be both direct (b has 90000000002) and mirrored.
  INSERT INTO kiesse_mirror_accounts(account_id,phone_number_id) VALUES(b,'90000000002');
  RAISE EXCEPTION 'expected mirror guard';
 EXCEPTION WHEN raise_exception THEN
  IF SQLERRM <> 'mirror channel must not have a WhatsApp configuration' THEN RAISE; END IF;
 END;
 BEGIN
  -- Same phone_number_id cannot be both mirrored (a has 90000000001) and direct.
  INSERT INTO whatsapp_config(user_id,account_id,phone_number_id,access_token)
  VALUES ('a1000000-0000-4000-8000-000000000001',a,'90000000001','synthetic');
  RAISE EXCEPTION 'expected direct send guard';
 EXCEPTION WHEN raise_exception THEN
  IF SQLERRM <> 'direct WhatsApp configuration forbidden for mirror channel' THEN RAISE; END IF;
 END;
 -- Hybrid mode: different phone_number_id on the same account is allowed.
 INSERT INTO kiesse_mirror_accounts(account_id,phone_number_id,enabled) VALUES(b,'90000000003',true);
 BEGIN
  PERFORM mirror_kiesse_event(b,'90000000002','wamid.hybridblk','+15550100002','inbound','blocked',t,false);
  RAISE EXCEPTION 'expected direct channel mirror rejection';
 EXCEPTION WHEN raise_exception THEN
  IF SQLERRM <> 'mirror channel unavailable' THEN RAISE; END IF;
 END;
 DELETE FROM kiesse_mirror_accounts WHERE account_id=b AND phone_number_id='90000000003';
 BEGIN
  PERFORM mirror_kiesse_event(a,'90000000001','wamid.disabled','+15550100001','inbound','disabled',t,false);
  RAISE EXCEPTION 'expected disabled mirror rejection';
 EXCEPTION WHEN raise_exception THEN
  IF SQLERRM <> 'mirror channel unavailable' THEN RAISE; END IF;
 END;

 UPDATE kiesse_mirror_accounts SET enabled=true WHERE account_id=a;
 PERFORM set_config('ci.kiesse_account',a::text,true);
 PERFORM set_config('ci.kiesse_timestamp',t::text,true);
 IF has_table_privilege('anon','public.kiesse_mirror_receipts','SELECT')
 OR has_table_privilege('authenticated','public.kiesse_mirror_receipts','INSERT')
 OR has_function_privilege('authenticated','public.mirror_kiesse_event(uuid,text,text,text,text,text,timestamptz,boolean)','EXECUTE')
 OR has_function_privilege('anon','public.mirror_kiesse_event(uuid,text,text,text,text,text,timestamptz,boolean)','EXECUTE')
 THEN RAISE EXCEPTION 'mirror privileges too broad'; END IF;
END;
$$;

SET LOCAL ROLE service_role;
DO $$
DECLARE
 a uuid := current_setting('ci.kiesse_account')::uuid;
 t timestamptz := current_setting('ci.kiesse_timestamp')::timestamptz;
 r jsonb;
 c uuid;
BEGIN
 r := mirror_kiesse_event(a,'90000000001','wamid.first','+15550100001','inbound','newest',t,false);
 IF r->>'duplicate' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'first event rejected'; END IF;
 c := (r->>'conversation_id')::uuid;
 FOR i IN 1..10 LOOP
  r := mirror_kiesse_event(a,'90000000001','wamid.first','+15550100001','inbound','newest',t,false);
  IF r->>'duplicate' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'retry not deduplicated'; END IF;
 END LOOP;
 r := mirror_kiesse_event(a,'90000000001','wamid.outbound','+15550100001','outbound','older',t-interval '1 minute',false);
 IF r->>'duplicate' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'outbound event rejected'; END IF;
 r := mirror_kiesse_event(a,'90000000001','wamid.outbound','+15550100001','outbound','older',t-interval '1 minute',false);
 IF r->>'duplicate' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'outbound retry duplicated'; END IF;
 BEGIN
  PERFORM mirror_kiesse_event(a,'90000000099','wamid.wrong','+15550100001','inbound','wrong',t,false);
  RAISE EXCEPTION 'expected wrong-channel rejection';
 EXCEPTION WHEN raise_exception THEN
  IF SQLERRM <> 'mirror channel unavailable' THEN RAISE; END IF;
 END;
 IF (SELECT count(*) FROM messages WHERE conversation_id=c) <> 2 THEN
  RAISE EXCEPTION 'unexpected message count'; END IF;
 IF (SELECT count(*) FROM kiesse_mirror_receipts WHERE account_id=a) <> 2 THEN
  RAISE EXCEPTION 'unexpected receipt count'; END IF;
 IF NOT EXISTS(SELECT 1 FROM conversations WHERE id=c AND account_id=a
   AND unread_count=1 AND last_message_text='newest' AND ai_autoreply_disabled)
 THEN RAISE EXCEPTION 'conversation state incorrect'; END IF;
 RAISE NOTICE 'Kiesse mirror sequential replay, channel guards and privileges passed';
END;
$$;
RESET ROLE;
ROLLBACK;
