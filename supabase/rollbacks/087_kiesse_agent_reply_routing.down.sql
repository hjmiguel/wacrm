-- Reversão da migração 087. Executar só depois de reverter o código do CRM.
-- As mensagens já enviadas e os respectivos recibos de espelho mantêm-se.
-- Para apenas desactivar, basta desligar o parâmetro no painel.
begin;
drop function if exists public.apply_kiesse_agent_reply_status(uuid,uuid,text,text,text,integer,text,text);
drop function if exists public.record_kiesse_agent_reply(uuid,uuid,text,text);
drop function if exists public.resolve_kiesse_agent_reply_route(uuid,uuid);
drop function if exists public.set_kiesse_agent_reply_setting(uuid,text,boolean,boolean,integer,uuid);
drop table if exists public.kiesse_agent_replies;
drop table if exists public.kiesse_agent_reply_settings_audit;
drop table if exists public.kiesse_agent_reply_settings;
commit;
