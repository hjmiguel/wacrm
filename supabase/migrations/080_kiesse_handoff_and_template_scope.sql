-- Kiesse P1/P2/P3 completion:
-- 1. Track explicit human handoff metadata alongside conversations.ai_autoreply_disabled.
-- 2. Separate message_templates by Kiesse WABA / channel ('clientes' | 'parceiros' | 'all')
--    and backfill the 39 existing approved templates accurately.
begin;

alter table public.conversations
  add column if not exists human_handoff_at timestamptz null,
  add column if not exists human_handoff_by uuid null references auth.users(id) on delete set null,
  add column if not exists human_handoff_reason text null;

create index if not exists conversations_account_ai_paused_idx
  on public.conversations (account_id, ai_autoreply_disabled)
  where ai_autoreply_disabled = true;

alter table public.message_templates
  add column if not exists kiesse_channel text not null default 'all';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'message_templates_kiesse_channel_check'
  ) then
    alter table public.message_templates
      add constraint message_templates_kiesse_channel_check
      check (kiesse_channel in ('clientes', 'parceiros', 'all'));
  end if;
end $$;

create index if not exists message_templates_account_kiesse_channel_idx
  on public.message_templates (account_id, kiesse_channel);

-- Backfill existing templates:
-- kiesse_partner_new_booking belongs to WABA Parceiros (050);
-- the remaining approved Kiesse catalog templates belong to WABA Clientes (501).
update public.message_templates
set kiesse_channel = 'parceiros'
where name = 'kiesse_partner_new_booking'
  and kiesse_channel = 'all';

update public.message_templates
set kiesse_channel = 'clientes'
where name <> 'kiesse_partner_new_booking'
  and kiesse_channel = 'all';

commit;
