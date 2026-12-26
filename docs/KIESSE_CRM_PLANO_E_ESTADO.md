[... earlier output omitted: 4022 lines, 575235 characters dropped from the start ...]
- **4 Flows P1 mantidos rigorosamente em `draft` (`trigger_type = manual`, `0` execuções):**
  1. `8b218bc6-8b40-4372-851c-e1fba665d32c` — *Kiesse Clientes — Boas-vindas e Triagem*
  2. `ed0b0d6f-8258-42c6-aea4-3292a5ed9234` — *Kiesse Clientes — Descoberta, Pedido de Reserva e Pagamento*
  3. `cf614db4-98b6-4635-9059-8b3a4b2d526b` — *Kiesse Parceiros — Boas-vindas e Autenticação* (**actualizado em rascunho** nos nós `welcome`, `sessao`, `ask_email`, `handoff_auth`, `menu` e `handoff_anuncios` para reflectir a regra **A2** e o Menu Parceiros 2.0)
  4. `4f645ee0-380b-401a-94d5-94169c1fb468` — *Kiesse Parceiros — Aprovação/Recusa de Reserva e Operação*
- **Verificação de templates nos flows P1:** `0` referências a templates inexistentes ou de WABA errada; mapeamento dos 43 templates sincronizados e dos 22 emissores nativos da secção `5.29` consolidado por canal (`501` Clientes vs `050` Parceiros) **sem alterar produção nem desactivar envios legados agora**.
- **Limpeza de keywords de teste nas automações (mantendo `0/8` OFF):**
  - `411a3c16-878f-4b33-b89b-1530e85b46aa` (*Kiesse — Triagem de novos pedidos*): `keywords: ["kiesse-pedido-teste"] → []`, `is_active = false`.
  - `50f9269b-139a-4247-b652-f9293a28f713` (*Kiesse Parceiros — Triagem de pedidos*): `keywords: ["kiesse-parceiro-pedido-teste"] → []`, `is_active = false`.

#### 4. A4 — Espelho Read-Only da Identidade do Parceiro Piloto no CRM

- **Commit em `hjmiguel/wacrm` `main`:** `f9577a6c86ce614ed4aed170c989e148f761a0ea`.
- **Migração aplicada (aditiva):** `supabase/migrations/082_kiesse_partner_identities.sql` — cria `public.kiesse_partner_identities` com:
  - **Campos estritamente permitidos:** `mbanji_user_id`, `name`, `verified_phone_e164`, `approval_status` (`active | revoked | inactive`), `permissions` (allowlist de 7 permissões de parceiro, sem privilégios admin), `source = 'mbanji'`, `read_only = true`, `verified_at`, `synced_at`, `revoked_at`, `revoked_reason` e ligação opcional `contact_id` ao contacto espelhado existente.
  - **Proibições aplicadas no parser e schema:** rejeição explícita (`HTTP 422`) de qualquer campo sensível (`password`, `password_hash`, `iban`, `bank_details`, `token`, `otp`, etc.) ou permissão administrativa (`admin`, `administrator`, `superadmin`, `*`).
  - **Deduplicação e conflito fail-closed:** `UNIQUE (account_id, mbanji_user_id)` + índice único parcial `kiesse_partner_identities_active_phone_uidx` em `(account_id, verified_phone_e164) WHERE approval_status = 'active' AND revoked_at IS NULL` (`HTTP 409 phone_conflict`).
  - **Read-only no CRM:** `REVOKE ALL` para `public/anon/authenticated`, `GRANT SELECT` apenas a `authenticated` com RLS por `account_id`, `GRANT SELECT, INSERT, UPDATE` apenas a `service_role` (sem `DELETE`); na API `/api/kiesse/partner-identity/sync`, `PUT/PATCH/DELETE` devolvem `405 read_only_mirror` e `POST` exige assinatura HMAC válida (`X-Kiesse-Timestamp` + `X-Kiesse-Signature`).
- **Sincronização executada (apenas piloto):**
  - Registo criado/verificado para `<parceiro piloto autorizado>` (`mbanji_user_id = 7`, `id = 8f9139c2-6fa2-4415-b151-abaf3393cc17`, ligado ao `contact_id = 12e6af61-de6b-4644-97c5-a019a84206a4`, `approval_status = active`, `read_only = true`, `7` permissões de parceiro, `0` campos sensíveis).
  - **Isolamento confirmado:** exactamente `1` linha total em `kiesse_partner_identities`; nenhum outro parceiro ou cliente foi importado.

#### 5. Evidências de Testes & Verificação de Invariantes

- **Vitest + TypeScript (`wacrm`):** **`10/10` ficheiros, `59/59` testes PASS** (`src/lib/kiesse` + `src/app/api/kiesse`) + `npx tsc --noEmit` limpo.
- **Testes em vivo no PostgreSQL/Supabase (A4):**
  - **Idempotência / Dedup:** upsert repetido `2x` manteve exactamente `1` registo sem duplicação.
  - **Conflito de telefone activo:** inserção de outro `mbanji_user_id` com o mesmo número activo bloqueada por `unique_violation` (`conflict_blocked = t`).
  - **Coerência e revogação isolada:** `approval_status = 'revoked'` sem `revoked_at` bloqueado por `check_violation` (`revoke_check_blocked = t`); simulação isolada de revogação com limpeza de permissões validada e revertida por rollback (`revoke_isolated_ok = t`), mantendo o piloto activo.
  - **Read-only no CRM:** sob `ROLE authenticated`, `INSERT`, `UPDATE` e `DELETE` bloqueados com `insufficient_privilege` (`ro_insert_blocked = t`, `ro_update_blocked = t`, `ro_delete_blocked = t`).
- **Invariantes finais confirmados:**
  - `https://mbanji.ao` → `HTTP 200`; `https://crm.mbanji.ao/api/health` → `HTTP 200`.
  - `whatsapp_config = 0` (P3 OFF); `0/8` automações activas; `4` flows `draft`, `2` `archived`, `0` `active`; `0` `flow_runs`; `ai_configs.is_active = false`.
  - ProxyPay intacto (`g_proxypay_enable = 1`, entidade `11367`, `g_proxypay_sandbox = ""`); flags `kiesse_partners_v2_enabled = 1` restritas ao piloto; `0` mensagens externas enviadas e `0` templates submetidos à Meta.

#### 6. Pré-validação Read-Only do Sync Geral (Aguardando Aprovação — NÃO Executado)

Auditoria read-only em `mbanji.ao` (apenas contagens, sem leitura nem cópia de dados de terceiros):
- **Parceiros (`role = vendor`) totais na base:** `22` (todos `status = publish`, `deleted_at IS NULL`).
- **Contas administrativas excluídas automaticamente:** `1` (`role = administrator`).
- **Parceiros activos com telefone preenchido no cadastro:** `22`.
- **Parceiros com telefone formalmente verificado em `kiesse_partner_verified_phones`:** `1` (exactamente o parceiro piloto; `0` duplicados, `0` revogados).
- **Parceiros com telefone apenas preenchido (NÃO verificado formalmente):** `21` — pela regra de segurança, **não podem ser sincronizados como verificados** até concluírem verificação formal na Mbanji (ou serem sincronizados por evento no momento em que concluírem a verificação inicial).
- **Plano proposto para aprovação posterior do Heitor:** após aprovação, activar sync incremental orientado a eventos Mbanji → CRM (`POST /api/kiesse/partner-identity/sync`) disparado apenas quando um parceiro conclui verificação formal de telefone, altera telefone ou sofre revogação/desactivação na Mbanji (com pré-validação `--dry-run` obrigatória antes de qualquer lote).

#### 7. Procedimento Exacto de Rollback (A3 & A4)

- **Rollback A3 (imediato em SQL a partir de `/workspace/mbanji-backups/crm-a3-a4-pre-20261221.json`):**
  1. Restaurar os 2 flows Fase 4 para `draft`: `UPDATE flows SET status = 'draft' WHERE id IN ('09ba95fc-5eec-4d4c-a7f6-92ac495b944c','6ea76878-8b83-4d78-b920-b31f6c95fa2a');`
  2. Restaurar o JSON anterior dos 6 nós de `cf614db4-98b6-4635-9059-8b3a4b2d526b`, `kiesse_agent_profiles` (`parceiros`) e `trigger_config.keywords` das 2 automações a partir do ficheiro de backup.
- **Rollback A4:**
  1. Código CRM: `git revert f9577a6c86ce614ed4aed170c989e148f761a0ea` em `hjmiguel/wacrm` `main`.
  2. Dados/Tabela aditiva: `DROP TABLE IF EXISTS public.kiesse_partner_identities;` (sem impacto em `contacts`, `conversations`, `flows` ou `mbanji.ao`).

---

### 5.31 Execução A5–A8 (Piloto Estrito, P3 OFF — 21/12/2026, WAT)

Correcção das anomalias identificadas em A1/A3, submissão do template `UTILITY` `504` corrigido na WABA `501`, preparação do mapeamento aditivo + flag piloto OFF dos 3 envios legados `host_*` → `050`, confirmação forense do ensaio `504` das `04:24 WAT`, auditoria consolidada de flags/isolamento/CRM e roteiro de ensaios interactivos pendentes no piloto.

#### 1. Configuração Primeiro — O que foi configurado vs desenvolvido
- **Configurado na aplicação (com backup prévio e auditoria em `kiesse_setting_audit_logs`):**
  - `kiesse_instagram_handoff_template` actualizado de `kiesse_continuar_conversa` (inexistente na Meta) para `""` (desligado de forma segura);
  - `kiesse_partner_legacy_050_pilot_enabled` inicializado a `"0"` (**OFF**);
  - `kiesse_commercial_handoff_template_name` mantido em `""` até aprovação final da Meta (sem activar envio geral).
- **Desenvolvimento mínimo aditivo (`bc-cms`, commit local `6df94f3`):**
  - `InstagramAgentService.php` + `whatsapp.blade.php`: removido o fallback hardcoded `kiesse_continuar_conversa` quando o campo está vazio e adicionado guard `template_disabled` (preservando o fallback de link `https://wa.me/...`).
  - `KiessePartnerLegacyBridgeService.php` + `SettingClass.php` + `KiesseSettingsManager.php` + `whatsapp.blade.php`: serviço puro e sem efeitos secundários para resolver/simular (dry-run) o mapeamento `host_*` (`501`) → `050`, com parâmetro editável e auditado no painel (`kiesse_partner_legacy_050_pilot_enabled`, default `0` OFF, allowlist estrita do piloto). **Zero alterações nos 3 listeners/comandos legados de produção global enquanto P3 OFF.**

#### 2. Correcção da configuração Instagram (`kiesse_instagram_handoff_template`)
- Auditoria dos 40 templates `APPROVED` na WABA `501`: **nenhum** é compatível com o handoff Instagram (que requer 2 parâmetros `[nome, resumo]` em `pt_BR`/`en_US`/`fr` para retoma de conversa IG → WhatsApp).
- **Decisão aplicada:** manter desligado (`kiesse_instagram_handoff_template = ""`), com guard no código para não tentar enviar template vazio/inexistente à Meta, mantendo o encaminhamento seguro via link `https://wa.me/...` com código `Ref IGxxxx`.

#### 3. Template `UTILITY` `504` (`kiesse_commercial_handoff_alert`) — Payload corrigido e estado Meta
- **Alinhamento de código verificado:** `KiesseCommercialHandoffService::escalate()` já envia exactamente 5 variáveis sanitizadas (`{{1}}` canal, `{{2}}` motivo, `{{3}}` contexto/ref. reserva, `{{4}}` última questão, `{{5}}` link autenticado do CRM) em `pt_PT` — **zero alterações necessárias** no serviço.
- **Submissão à Meta Graph API (`v26.0`, WABA Clientes `501`):**
  1. Primeira submissão com texto fixo após `{{5}}` resolveu definitivamente o erro anterior `2388299` (`HTTP 200`, `id = 1920967272223423`), mas o classificador automático devolveu `REJECTED` (`INCORRECT_CATEGORY`) devido ao termo *"comercial"* no texto/rodapé.
  2. Edição in-place do mesmo template (`id = 1920967272223423`) com redacção neutra de notificação de atendimento/suporte (sem termo *"comercial"*, sem PII desnecessária, 5 variáveis posicionais, texto fixo antes de `{{1}}` e após `{{5}}`, exemplos 100% genéricos):
     - **Corpo submetido (`UTILITY`, `pt_PT`):**
       ```text
       Notificação de atendimento Mbanji: foi registado um pedido de acompanhamento humano.
       Canal de origem: {{1}}
       Motivo: {{2}}
       Referência e contexto: {{3}}
       Última questão em aberto: {{4}}
       Ligação do painel de atendimento: {{5}}
       Aceda ao painel autenticado para consultar o registo e responder ao pedido.
       ```
     - **Estado actual na Meta:** `PENDING` (`id = 1920967272223423`, `category = UTILITY`, `language = pt_PT`).
- **Envio geral NÃO activado:** `kiesse_commercial_handoff_template_name` permanece `""` enquanto o template estiver `PENDING` (evitando falhas dentro da janela 24h) e a allowlist permanece restrita ao `<parceiro piloto autorizado>`.

#### 4. Mapeamento dos 3 envios legados `host_*` (`501`) → WABA `050` (Flag Piloto OFF + Dry-Run)

| Evento legado (WABA `501`) | Origem em `bc-cms` | Template destino (WABA `050`) | Mapeamento de parâmetros | Deduplicação / Estado |
|---|---|---|---|---|
| `host_booking_created` (8 vars + URL) | `SendWhatsappBookingListen.php` | `kiesse_partner_new_booking` (`APPROVED`, 5 vars) | `{{1}}` primeiro nome parceiro, `{{2}}` título serviço, `{{3}}` início `dd/mm/YYYY`, `{{4}}` fim `dd/mm/YYYY`, `{{5}}` ref. pedido | Quando `booking.status = processing` e `KiessePartnerNotifier` está activo, resolve `skip_deduplicated` (0 duplicados) |
| `host_payment_confirmed` (9 vars + URL) | `SendWhatsappUpdateBookingListen.php` | `kiesse_partner_payment_confirmed` (`APPROVED`, 4 vars) | `{{1}}` ref. reserva, `{{2}}` título serviço, `{{3}}` `dd/mm/YYYY a dd/mm/YYYY`, `{{4}}` montante liquidado (sem `Kz`, já fixo no template) | Mapeamento directo 1:1 para WABA `050` |
| `host_checkin_reminder_v6` (5 vars) | `WhatsappSendCheckinCheckoutReminders.php` | *(Lacuna confirmada na WABA `050`)* | N/A — não existe equivalente aprovado na WABA `050` | Resolve `legacy_501` (`gap_no_050_template`); nenhum novo template submetido sem aprovação explícita |

- **Produção global 100% intacta:** `kiesse_partner_legacy_050_pilot_enabled = "0"` (OFF) e os 3 listeners/comandos legados não foram alterados enquanto P3 está OFF.
- **Testes dry-run isolados (`0` envios Meta, `0` escritas externas):** **8/8 PASS** (IG vazio, flag OFF mantém `legacy_501`, não-piloto bloqueado com `blocked_not_pilot`, dedup `host_booking_created` em `processing`, mapeamento 5 params `kiesse_partner_new_booking`, mapeamento 4 params `kiesse_partner_payment_confirmed`, lacuna `host_checkin_reminder_v6`, flag confirmada OFF na BD).

#### 5. Confirmação forense do teste `504` das `04:24 WAT` e estado dos ensaios
- **Registo na BD Mbanji:** `kiesse_commercial_handoff_notifications.id = 43` (`operation_id = d5e7136f-a2d2-47d3-a92d-3f07c8c77db5`, `channel = clientes`, `status = sent`, `provider_message_id` presente, criado às `04:24:08 WAT`, actualizado às `04:24:09 WAT`, **0 duplicados**).
- **Correcção forense de webhook Meta (`whatsapp_webhook_events`):**
  - `id = 3247` (`sent`) e `id = 3248` (`delivered`) às `04:24:10 WAT` correspondem à **resposta ao cliente piloto** no canal `501`.
  - `id = 3249` às `04:24:11 WAT` corresponde ao **envio ao número comercial `504`** e registou `status_type = sent`, `processing_status = processed`, `error_message = null`, **sem webhook `delivered` subsequente registado na BD** (corrigindo a atribuição anterior em §5.26).
- **CRM (`kiesse_channel_handoffs`):** conversa do piloto (`c3b08758-fe4c-400e-bf18-b96989795328`) confirmada com `channel = clientes`, `paused = true`, `sync_status = confirmed`, `operation_id = d5e7136f-a2d2-47d3-a92d-3f07c8c77db5`, sem afectar `parceiros`.
- **Janela Meta `504 → 501`:** `whatsapp_sessions.id = 121` aberta em `20/12/2026 16:01:15 WAT` → expira em **`21/12/2026 16:01:15 WAT`**.
- **Reservas `#1000129` e `#1000130`:** não repetidas (0 novos envios, 0 pagamentos reais).

#### 6. Estado consolidado das flags, isolamento `501/050` e visibilidade CRM read-only
- **Mbanji (`core_settings`):**
  - `kiesse_commercial_handoff_enabled_clientes_501 = "1"`, `kiesse_commercial_handoff_enabled_parceiros_050 = "1"` (restritos à allowlist do `<parceiro piloto autorizado>`, destino `504`);
  - `kiesse_commercial_handoff_template_name = ""`, `kiesse_commercial_handoff_template_lang = "pt_PT"`;
  - `kiesse_client_decision_notify_enabled = "0"`, `kiesse_client_decision_notify_pilot_only = "1"`;
  - `kiesse_partners_v2_enabled = "1"` (allowlist piloto), `panel_link_ttl = "10"` min, `stepup_ttl = "15"` min;
  - `kiesse_instagram_enabled = "1"`, `kiesse_instagram_handoff_template = ""` (desligado);
  - `kiesse_partner_legacy_050_pilot_enabled = "0"` (**OFF**);
  - `whatsapp_handoff_number = ""`; `kiesse_booking_summary_next_steps` = texto por omissão;
  - **ProxyPay intacto:** `g_proxypay_enable = "1"`, `g_proxypay_entity_id = "11367"`, `g_proxypay_sandbox = ""`.
- **CRM (`wacrm` / Supabase, workspace Mbanji):**
  - `whatsapp_config = 0` (**P3 OFF**); `0/8` automações activas; `4` flows `draft`, `2` `archived`, `0` `active`; `ai_configs.is_active = false`, `auto_reply_enabled = false`; `kiesse_agent_profiles` (`clientes`, `parceiros`) em `mode = test`;
  - `kiesse_partner_identities`: `total = 1` (apenas `<parceiro piloto autorizado>`, `mbanji_user_id = 7`, `approval_status = active`, `source = mbanji`, `read_only = true`, `7` permissões, `revoked_at = NULL`, 0 credenciais/dados bancários; **21 parceiros sem verificação formal mantidos não elegíveis**). Visibilidade actual no CRM via `GET /api/kiesse/partner-identity/sync` (autenticado `role >= agent`, `read_only: true`) e RLS `SELECT`-only na BD (sem widget dedicado na UI do Inbox).

#### 7. O que já passou vs ensaios interactivos pendentes no piloto (sem tocar em `#1000129/#1000130`)
- **Já validado em produção no piloto (PASS):**
  - Autenticação `050` e acesso contínuo **A2** pós-expiração (`05:31 WAT`, `CONTA` sem re-auth);
  - Aprovação `#1000129` e recusa `#1000130` via `050` + notificação `501` idempotente + sync pipelines CRM;
  - `APOIO HUMANO` no `501` + envio `504` dentro da janela 24h (`sent`) + pausa de IA sincronizada no CRM.
- **Pendente para concluir validação interactiva no piloto:**
  1. **Canal `050` — Link temporário `PAINEL` (single-use + anti-replay `410`):** enviar `PAINEL`, abrir o link uma vez e confirmar que a segunda abertura devolve `410 Gone`.
  2. **Canal `050` — Step-up para dados sensíveis/bancários:** enviar `DADOS BANCÁRIOS` (ou `ALTERAR IBAN`) e confirmar que exige step-up (sem expor dados sem validação extra).
  3. **Canal `501` (ou `050`) — Entrega `504` confirmada + teste fora da janela 24h:** confirmar no aparelho `504` se a mensagem das `04:24 WAT` chegou; após `16:01:15 WAT` de `21/12/2026` e assim que a Meta aprovar `kiesse_commercial_handoff_alert` (`APPROVED`), configurar o nome do template no painel (mantendo allowlist piloto) e enviar `APOIO HUMANO` num canal não pausado (ex.: `050`, opção `8`) para validar entrega via template `UTILITY` fora da janela 24h.

#### 8. Invariantes e Rollback (A5–A8)
- **Saúde verificada:** `https://mbanji.ao` (`HTTP 200`) e `https://crm.mbanji.ao/api/health` (`HTTP 200`).
- **Backups preservados:** `/workspace/mbanji-backups/supabase-wacrm-20261220.sql.gz`, `/workspace/mbanji-backups/crm-a3-a4-pre-20261221.json`, `/workspace/mbanji-backups/mbanji-core-settings-a5-a8-pre-20261221.json` e cópias `.bak-20261221-a5-a8` dos 4 ficheiros editados em `bc-cms`.
- **Rollback exacto:**
  1. Código `bc-cms`: `git revert 6df94f3` (ou restaurar os 4 ficheiros `.bak-20261221-a5-a8` e remover `KiessePartnerLegacyBridgeService.php`).
  2. Configuração `core_settings`: restaurar `kiesse_instagram_handoff_template` a partir de `/workspace/mbanji-backups/mbanji-core-settings-a5-a8-pre-20261221.json` e remover/manter `kiesse_partner_legacy_050_pilot_enabled = "0"`.
  3. Template Meta `1920967272223423`: não referenciado em `core_settings` (`kiesse_commercial_handoff_template_name = ""`), impacto zero se não usado; eliminável no WhatsApp Manager se desejado.

### 5.32 Sincronização incremental de parceiros verificados (`mbanji.ao → CRM`), regra «dados bancários só na Mbanji web», conferência ProxyPay sandbox e estado do template Meta `504` (22/12/2026)

Execução aprovada pela gestão em 22/12/2026 (`01:29 WAT`) seguindo estritamente a regra permanente **CONFIGURAÇÃO PRIMEIRO**, preservando produção intacta, P3 desligado e zero mensagens reais enviadas a clientes ou parceiros.

#### 1. Aplicação da regra CONFIGURAÇÃO PRIMEIRO (Configurado vs. Desenvolvido)

- **Configurado na aplicação (sem código novo):**
  - **CRM (Supabase — backup prévio em `/workspace/mbanji-backups/crm-banking-config-backup-20261222.json`):**
    - `public.kiesse_agent_profiles` (`profile_key = 'parceiros'`): instruções actualizadas para fixar que dados bancários (IBAN, banco, conta de recebimento) **nunca** são recolhidos, consultados ou alterados via WhatsApp — encaminhando sempre para a Mbanji web (`https://mbanji.ao/login`).
    - `public.flow_nodes` do fluxo em rascunho *Kiesse Parceiros — Boas-vindas e Autenticação* (`7eb1b726-ca92-4a04-974c-be58b99d106f` e `8039d4a3-032d-407f-bba2-14bb8a4296aa`): notas e opções alinhadas com a regra «dados bancários exclusivamente na Mbanji web» (fluxo mantido em `draft`).
  - **`mbanji.ao` (`Admin → Settings → Whatsapp Settings`, validado e auditado em `kiesse_setting_audit_logs`):**
    - `kiesse_partner_identity_sync_enabled = 1` activado após aprovação da gestão, com auditoria gravada.
- **Desenvolvido por lacuna real (com justificação — `mbanji.ao`, commit local `5bee4fc`, backups `.bak-20261222` preservados):**
  1. **Sincronização incremental event-driven (`mbanji.ao → CRM`):** a `mbanji.ao` ainda não possuía serviço nem parâmetro de painel para emitir sincronizações incrementais para o endpoint HMAC existente `POST https://crm.mbanji.ao/api/kiesse/partner-identity/sync` (A4). Criado `KiessePartnerIdentitySyncService` (reutilizando `KiesseMessageMirror::signature` HMAC-SHA256, idempotente), exposto o parâmetro editável `kiesse_partner_identity_sync_enabled` em `KiesseSettingsManager`, `SettingClass.php` (permissão `setting_update`) e `whatsapp.blade.php`, e ligados os hooks em `KiessePartnerIdentityService` (`recordVerifiedPhone`, `revokeUserVerifications`) e `ModuleProvider` (`User::saved`, `User::deleted`).
  2. **Regra permanente «dados bancários exclusivamente na Mbanji web» (`mbanji.ao`):** `KiessePartnerTools::bankAndPayouts` anteriormente pedia step-up e lia `bc_payouts`, e `KiessePartnerAgentService` não interceptava pedidos bancários/IBAN antes do LLM. Adicionado interceptor determinístico `isBankingWebOnlyMessage` em `KiessePartnerAgentService` (encaminha directamente para `https://mbanji.ao/login` e nunca guarda nem ecoa IBAN no histórico), actualizada `consultar_dados_bancarios_parceiro` para devolver estritamente `web_only = true` + `https://mbanji.ao/login`, e alinhado o texto do painel em `whatsapp.blade.php`.

#### 2. Sincronização incremental de parceiros verificados — Guardas, contagens e testes

- **Contagem real validada (sem backfill dos não verificados):**
  - **1 parceiro elegível** (`<parceiro piloto autorizado>`, `mbanji_user_id = 7`, conta `publish`, role `vendor`, telefone formalmente verificado em `kiesse_partner_verified_phones`) sincronizado e confirmado no CRM (`public.kiesse_partner_identities`: `1` linha `active`, `synced_at = 2026-12-22 00:40:16 UTC` / `01:40 WAT`).
  - **22 parceiros `publish` sem verificação formal** em `kiesse_partner_verified_phones` permanecem **100% bloqueados** (`eligible = false`, `sync = false`, `reason = not_formally_verified`, `payload = null`).
- **Suite automatizada na `mbanji.ao` (19/19 asserções PASS; mutações sintéticas em transacção revertida; 0 mensagens WhatsApp reais):**
  - Activação auditada do parâmetro `kiesse_partner_identity_sync_enabled` (**PASS**);
  - Avaliação e sincronização live idempotente 2× consecutivas para `POST https://crm.mbanji.ao/api/kiesse/partner-identity/sync` (`HTTP 200` em ambas, mantendo 1 única linha no CRM) (**PASS**);
  - Bloqueio de todos os 22 parceiros sem verificação formal (**PASS**);
  - Bloqueio e emissão de `revoked` em: conflito/duplicação de telefone (`duplicate_phone_conflict`), conta com role `administrator` (`admin_role_blocked`), conta suspensa/inactiva (`account_inactive`), alteração de telefone (`phone_changed`) e revogação formal (`revoked_at` preenchido) (**PASS**);
  - Flag `kiesse_partner_identity_sync_enabled = 0` salta sincronização (`sync_disabled`) (**PASS**);
  - Regra bancária web-only: detecção de `DADOS BANCÁRIOS`, pedido de alteração de IBAN e IBAN bruto (sem falsos positivos em `MENU`/`PAINEL`/reservas), resposta determinística com `https://mbanji.ao/login` sem ecoar IBAN, e ferramenta `consultar_dados_bancarios_parceiro` devolvendo `web_only = true` (**PASS**).

#### 3. Conferência ProxyPay sandbox + Template Meta `504` (read-only)

- **ProxyPay (`mbanji.ao`, `core_settings` + `ProxyPayGateway.php`):**
  - **Produção 100% intacta:** `g_proxypay_enable = 1`, `g_proxypay_entity_id = 11367`, `g_proxypay_api_key = SET`, `g_proxypay_sandbox` vazio (OFF).
  - **Sandbox:** `g_proxypay_sandbox_api_key` está **`EMPTY`**. Para habilitar um teste isolado da entidade sandbox `30037` sem tocar em produção, preencher no painel **`Admin → Settings → Payment Settings` → secção `Multicaixa (ProxyPay)` → campo `ProxyPay Sandbox API Token` (`g_proxypay_sandbox_api_key`)**, mantendo **`Enable ProxyPay Sandbox?` (`g_proxypay_sandbox`) DESLIGADO**.
- **Template Meta `kiesse_commercial_handoff_alert` (`id = 1920967272223423`, Graph API `v26.0`):**
  - Estado live confirmado: **`status = APPROVED`**, `category = UTILITY`, `language = pt_PT`, `rejected_reason = NONE`.
  - Na `mbanji.ao`, o campo `kiesse_commercial_handoff_template_name` permanece vazio até decisão da gestão para activar o envio fora da janela de 24h no canal comercial `504`.

#### 4. Integridade operacional confirmada

- **P3 continua DESACTIVADO**; `0/8` automações activas no CRM; `4` fluxos P1 em `draft` e `2` arquivados; `mbanji.ao` permanece como emissor único Meta; `g_proxypay_sandbox` desligado (produção `11367` inalterada); **0** mensagens WhatsApp enviadas a clientes ou parceiros.


### 5.33 Activação do template `UTILITY` `kiesse_commercial_handoff_alert` e teste controlado fora da janela de 24h no WhatsApp comercial `504` (22/12/2026)

Execução aprovada pela gestão em 22/12/2026 (`01:44 WAT`) seguindo estritamente a regra permanente **CONFIGURAÇÃO PRIMEIRO**: **100% configurado, 0 código novo**.

#### 1. Backup e configuração aplicada (auditada)

- **Backup prévio** das 8 linhas `core_settings` `kiesse_commercial_handoff_*` guardado em `/workspace/mbanji-backups/mbanji-handoff-template-pre-20261222.json` (backups anteriores preservados).
- **Configuração via `KiesseSettingsManager::updateSettingWithAudit`** (mesmo validador do painel `Admin → Settings → Whatsapp Settings`):
  - `kiesse_commercial_handoff_template_name`: `""` → `"kiesse_commercial_handoff_alert"` — auditoria `kiesse_setting_audit_logs` `id = 47` (`2026-12-22 01:48:10 WAT`).
  - `kiesse_commercial_handoff_template_lang`: já `pt_PT` (inalterado; sem nova linha de auditoria por não haver alteração).
- **Destino e piloto inalterados:** `kiesse_commercial_handoff_target` e os destinos por canal (`..._clientes_501`, `..._parceiros_050`) continuam no WhatsApp comercial `504`; `kiesse_commercial_handoff_pilot_allowlist` mantém as `2` entradas do piloto autorizado (envio geral **não** aberto); `enabled_clientes_501 = 1`, `enabled_parceiros_050 = 1`.

#### 2. Janela de 24h do `504` expirada

- Última mensagem recebida do comercial `504` (webhook `message` + sessão `whatsapp_sessions`): `2026-12-20 16:01 WAT`.
- `KiesseCommercialHandoffService::hasOpen24hWindow(504)` = `false` às `01:48 WAT` de 22/12 → um envio em texto livre seria bloqueado (`meta_window_closed`); com o template configurado, o serviço usa obrigatoriamente `sendTemplate` (`UTILITY`, `pt_PT`).

#### 3. Disparo único controlado + idempotência

- Caminho real de produção: `KiesseCommercialHandoffService::escalate()` (canal `clientes`, origem = número do piloto autorizado da allowlist), `operation_id = pilot-handoff-template-test-20261222-01`, `test_mode = true`.
- Variáveis do template (resumo minimizado, sem histórico, credenciais, PII ou dados de pagamento): `{{1}}` = `Clientes 501` (rótulo de canal gerado pelo serviço), `{{2}}` = `Validação controlada do template UTILITY fora da janela de 24h`, `{{3}}` = `Teste técnico autorizado pela gestão (sem reserva real)`, `{{4}}` = `Confirmação visual de recepção no WhatsApp comercial 504`, `{{5}}` = ligação autenticada do inbox CRM da conversa de origem.
- **Resultado:** `status = sent`, `notified = true`, `wamid.HBgMMjQ0OTc2MDk4NTA0FQIAERgSQkEyRjVDRTI2NTFGNzUzNjUxAA==`, registo `kiesse_commercial_handoff_notifications` `id = 47` às `01:48:28 WAT`; webhook de estado Meta `sent` às `01:48:29 WAT`, sem erro. Até `01:49:54 WAT` ainda sem webhook `delivered`/`read` (entregas anteriores ao `504` chegaram minutos a horas depois).
- **Idempotência:** 2.ª chamada com o mesmo `operation_id` → `status = duplicate`, `notified = false`; `1` única linha para o `operation_id` e `1` único evento de estado desde `01:48 WAT`.
- **Efeito lateral reposto:** `escalate()` pausa o canal de origem; o canal `clientes` do piloto de origem (antes não pausado) ficou pausado e foi reposto ao estado anterior via `manual_resume` às `01:49:30 WAT`.
- Pendente: confirmação visual de recepção no WhatsApp comercial `504` pela gestão.

#### 4. Integridade operacional confirmada

- **P3 continua DESACTIVADO**; `0/8` automações activas no CRM; `4` fluxos P1 em `draft` e `2` arquivados; `mbanji.ao` permanece como emissor único Meta; ProxyPay produção `11367` inalterado (`g_proxypay_sandbox` desligado); **1** única mensagem enviada, exclusivamente para o WhatsApp comercial `504`; **0** mensagens a clientes ou parceiros.


### 5.34 Melhoria de apresentação do template `UTILITY` (`kiesse_commercial_handoff_alert_v2`), activação auditada e validação visual (22/12/2026)

Na sequência da revisão visual solicitada pela gestão em 22/12/2026 (regra permanente **CONFIGURAÇÃO PRIMEIRO**: **100% configurado no painel e na Meta, 0 código novo**):

1. **Validação visual do template v1 e pedido de melhoria de apresentação:**
   - Após envio controlado do template `kiesse_commercial_handoff_alert` (`pt_PT`) ao `<parceiro piloto autorizado>` às `02:04:45 WAT` (`delivered` às `02:05:17 WAT`), a gestão confirmou a recepção e pediu uma apresentação mais limpa e estruturada.
2. **Submissão e aprovação do template v2 na Meta (`WABA 878659905214238`, Graph API `v26.0`):**
   - Submetido `kiesse_commercial_handoff_alert_v2` (`id = 1862374664801338`, `category = UTILITY`, `language = pt_PT`), mantendo estritamente os mesmos 5 parâmetros minimizados (`{{1}}` a `{{5}}`), com cabeçalho `Atendimento Mbanji`, rótulos em negrito separados por linhas em branco (`*Canal:*`, `*Motivo:*`, `*Contexto:*`, `*Última questão:*`, `*Aceder ao painel:*`), frase final orientadora e rodapé `Mbanji • Acompanhamento Comercial`.
   - Aprovado pela Meta (`status = APPROVED`, `rejected_reason = NONE`) às `02:23 WAT` de 22/12/2026.
3. **Activação por configuração (auditada) e validação visual pela gestão:**
   - Actualizado via `KiesseSettingsManager` o parâmetro `kiesse_commercial_handoff_template_name`: `kiesse_commercial_handoff_alert` → `kiesse_commercial_handoff_alert_v2`, mantendo `kiesse_commercial_handoff_template_lang = pt_PT` e o destino oficial no WhatsApp comercial `504` inalterados.
   - Enviado 1 teste controlado da v2 ao `<parceiro piloto autorizado>` às `02:23:49 WAT` (webhook `whatsapp_webhook_events` `id = 3589`, `status = sent`, sem erros).
   - **Confirmação visual da gestão:** recebida às `07:14 WAT` de 22/12/2026.
4. **Integridade operacional confirmada:**
   - **P3 continua DESACTIVADO**; `0/8` automações activas no CRM; `4` fluxos P1 em `draft` e `2` arquivados; `mbanji.ao` permanece emissor único Meta; ProxyPay produção `11367` intacto (`g_proxypay_sandbox` desligado); rotina temporária de vigia da aprovação Meta removida após conclusão.



### 5.35 Validação isolada do ProxyPay Sandbox (entidade 30037) (22/12/2026)

Validação pedida pela gestão em 22/12/2026, após preencher o `ProxyPay Sandbox API Token` no painel (regra permanente **CONFIGURAÇÃO PRIMEIRO**: teste **100% por configuração existente**, **0 código novo** na aplicação; apenas um script temporário de teste, removido logo após a execução):

1. **Estado das definições em `core_settings` (leitura, valores de chaves nunca expostos):**
   - `g_proxypay_enable = "1"` (inalterado desde 20/11/2026).
   - `g_proxypay_entity_id = "11367"` (produção, inalterado desde 20/11/2026).
   - `g_proxypay_api_key` = **SET**; `g_proxypay_sandbox_api_key` = **SET** (gravado às `07:23:44`, hora registada na BD).
   - **Atenção — `g_proxypay_sandbox = "1"` (LIGADO)**, actualizado às `07:24:12` (hora registada na BD), no mesmo momento em que o token sandbox foi guardado. Na conferência anterior (secção 5.32) estava vazio (OFF). **Não foi alterado nesta validação** (regra: não mexer nesta definição); fica a aguardar decisão da gestão.
   - Efeito enquanto estiver ligado, segundo `modules/Booking/Gateways/ProxyPayGateway.php`: `apiBase()` passa a `https://api.sandbox.proxypay.co.ao` e é usado o token sandbox; a entidade mostrada ao cliente continua a ser `11367`; o webhook valida a entidade contra `11367`, pelo que pagamentos sandbox (entidade `30037`) seriam rejeitados com *Entity mismatch*. Ou seja, novas referências Multicaixa geradas pelo site iriam para o sandbox e não seriam pagáveis na entidade de produção.
   - Impacto observado até à verificação: **0** reservas criadas/actualizadas e **0** metadados `proxypay_*` alterados desde as `06:00` (hora BD); **0** entradas `ProxyPay` no log de 22/12/2026.
2. **Gateway (`modules/Booking/Gateways/ProxyPayGateway.php`):**
   - URLs: produção `https://api.proxypay.co.ao`; sandbox `https://api.sandbox.proxypay.co.ao`.
   - Cabeçalhos: `Authorization: Token <token>`, `Accept: application/vnd.proxypay.v2+json`.
   - Fluxo: `POST /reference_ids` (aloca o identificador) → `PUT /references/{id}` com `amount`, `end_datetime` (ISO8601, `Africa/Luanda`) e `custom_fields`. O gateway não usa `GET`/`DELETE` de referências.
3. **Teste HTTP isolado contra o sandbox (token lido apenas em memória):**
   - `POST /reference_ids` → **HTTP 200**, referência de teste `764338682`.
   - `PUT /references/764338682` (valor simbólico `100.00`, `end_datetime` +1 dia, `custom_fields.test`) → **HTTP 204** (referência criada/activada).
   - `GET /references/764338682` → **HTTP 404**; `GET /references` → **HTTP 404**. A API RPS v2 não documenta leitura de referências (apenas `PUT`/`DELETE /references/{id}`, `POST /reference_ids`, `GET`/`DELETE /payments`), pelo que a consulta individual não é suportada; a confirmação de criação é o `204` do `PUT`.
   - `GET /payments` → **HTTP 200**, entidade devolvida **`30037`** (confirma que o token sandbox pertence à entidade de testes `30037`); **0** pagamentos associados à referência de teste.
   - `DELETE /references/764338682` → **HTTP 204** (referência de teste eliminada; sandbox limpo).
   - Não foi simulado pagamento mock (`POST /payments` sandbox), para não disparar webhook para o site.
4. **Integridade:**
   - Nenhuma reserva criada, nenhum email ou mensagem WhatsApp enviado, nenhuma definição alterada.
   - Reconfirmação final: `g_proxypay_enable = "1"`, `g_proxypay_entity_id = "11367"`, `g_proxypay_api_key` SET, `g_proxypay_sandbox_api_key` SET; **`g_proxypay_sandbox = "1"` continua LIGADO** (não estava OFF como previsto).
   - **Pendente de decisão da gestão:** desligar `Enable ProxyPay Sandbox?` no painel (`Admin → Settings → Payment Settings → Multicaixa (ProxyPay)`) para repor o comportamento de produção `11367`.
   - **P3 continua DESACTIVADO**; `0/8` automações activas no CRM; `4` fluxos P1 em `draft`; `mbanji.ao` permanece emissor único Meta.

### 5.36 Execução Fase 0 + Fase 1 — Backups pré-cutover, teste sombra CRM, automações internas e piloto 050 sem duplicação (22/12/2026)

Execução aprovada pela gestão em 22/12/2026 do plano gradual de activação do CRM / pré-cutover P3 (Fase 0 + Fase 1), segundo a regra permanente **CONFIGURAÇÃO PRIMEIRO**: **0 código novo** na aplicação; apenas leitura, configuração existente e scripts temporários de verificação, removidos após execução.

1. **Fase 0 — Backups frescos (fora do repositório, segredos redigidos):**
   - `mbanji.ao`: `core_settings` com `name LIKE 'kiesse_%' OR name LIKE 'whatsapp_%' OR name LIKE 'g_proxypay_%'` — **65** linhas; valores de chaves com `api_key`/`token`/`secret`/`password` substituídos por `[REDACTED_SET]`/`[EMPTY]`.
   - CRM (Supabase, workspace Mbanji): `flows` (6), `flow_nodes` (65), `automations` (8) + `automation_steps` (17), `kiesse_agent_profiles` (2), `ai_configs` (1, chaves redigidas), `whatsapp_config` (0), `kiesse_partner_identities` (1).
   - Backups anteriores preservados (nenhum apagado).

2. **Fase 1A — Auditoria das 8 automações do workspace Mbanji:**
   | Automação | Gatilho | Passos | Classificação | Estado |
   |---|---|---|---|---|
   | Kiesse — Alerta SLA aprovação parceiro | `deal_stage_changed` | `wait` 12h → `condition` (etiqueta) → `add_tag` | 100% interna | **ON** |
   | Kiesse — Escalonamento para atendimento humano | `tag_added` («Atendimento humano») | `add_tag` («Prioridade Humana») → `assign_conversation` | 100% interna | **ON** |
   | Kiesse — Nova reserva pendente (alerta parceiro) | `deal_stage_changed` | `condition` (etiqueta) → `remove_tag` | 100% interna | **ON** |
   | Kiesse — Pagamento Multicaixa confirmado | `deal_stage_changed` | 3× `remove_tag` | 100% interna | **ON** |
   | Kiesse — Reserva aprovada (resumo e referência Multicaixa) | `deal_stage_changed` | 2× `remove_tag` | 100% interna | **ON** |
   | Kiesse — Reserva recusada ou expirada | `deal_stage_changed` | 3× `remove_tag` | 100% interna | **ON** |
   | Kiesse — Triagem de novos pedidos | `keyword_match` (lista vazia) | `create_deal` | 100% interna | **ON** |
   | Kiesse Parceiros — Triagem de pedidos | `keyword_match` (lista vazia) | `create_deal` | 100% interna | **ON** |

   - Resultado: **8/8 activadas** às `07:52:46 WAT`; **0** mantidas OFF por envio externo (nenhum passo `send_*`, template ou webhook). Os templates referidos nas descrições estão apenas «preparados no texto».
   - Alcance real limitado: o CRM não tem `whatsapp_config` no workspace Mbanji (não recebe webhooks Meta) e o motor não dispara `deal_stage_changed` a partir de mudanças de estágio; as duas triagens têm lista de palavras-chave vazia e, pelo motor (`triggerMatches`), nunca correspondem. `automation_logs = 0`.

3. **Fase 1B — Teste sombra (leitura, 0 mensagens):**
   1. **Acesso contínuo A2 — PASS:** `mbanji.ao` tem 1 telefone formalmente verificado (`<parceiro piloto autorizado>`, `mbanji_user_id = 7`); 23 parceiros `publish`, dos quais **22** sem verificação formal. O espelho CRM `kiesse_partner_identities` contém exactamente 1 registo (`mbanji_user_id = 7`, `active`, `read_only = true`, não revogado). Perfil `parceiros` e fluxo «Parceiros — Boas-vindas e Autenticação» aplicam A2 e remetem números não verificados para o percurso nativo por e-mail.
   2. **Dados bancários só na web — PASS com observação menor:** `KiessePartnerTools` devolve `web_only = true` e `https://mbanji.ao/login`; perfil `parceiros` e nó `handoff_auth` dizem o mesmo. Observação: o nó `handoff_anuncios` diz «dados bancários e operações sensíveis exigem step-up obrigatório», formulação ambígua (pode sugerir gestão bancária via WhatsApp após step-up); a rever antes da Fase 2.
   3. **Handoff comercial (WhatsApp comercial 504) com template v2 — PASS com observação:** `mbanji.ao` usa `kiesse_commercial_handoff_template_name = kiesse_commercial_handoff_alert_v2`, `pt_PT`, destino WhatsApp comercial 504 nos dois canais. O espelho de templates do CRM não contém a v2 nem a v1 `kiesse_commercial_handoff_alert` (só o antigo `kiesse_handoff_alert`); os nós de handoff do CRM apenas marcam a conversa como pendente para a equipa, sem template. Sem impacto enquanto o CRM não for emissor.
   4. **Isolamento 501/050 e espelho read-only — PASS:** perfis `clientes` (modo `test`) e `parceiros` (modo `test`) delimitam os canais e encaminham cruzamentos; etiquetas «Clientes 501» e «Parceiros 050» existem; identidade espelhada é `read_only`.
   5. **Pipelines/templates/keywords — PASS com observação:** os 4 fluxos P1 estão em `draft` com gatilho `manual`; palavras-chave de teste (`kiesse-*-teste`) existem apenas nos 2 fluxos `archived`. Observação: 2 nós de rascunho contêm o texto «[Rascunho / modo sombra]», que não deve chegar a utilizadores se os fluxos forem publicados sem revisão.

4. **Fase 1C — Piloto `kiesse_partner_legacy_050_pilot_enabled = 1`:**
   - Allowlist verificada antes da activação: o flag é limitado por `kiesse_partners_v2_pilot_allowlist`, que contém **exactamente 1** número (`<parceiro piloto autorizado>`).
   - Activação via `KiesseSettingsManager::updateSettingWithAudit` (`"0"` → `"1"`) às `07:52:53 WAT`, **auditoria id 49** em `kiesse_setting_audit_logs`.
   - Dry-run do resolvedor `KiessePartnerLegacyBridgeService::resolve` (sem envios): para o piloto, `host_booking_created` → `partner_050` (`kiesse_partner_new_booking`), ou `skip_deduplicated` quando a reserva está `processing` e o notificador de parceiros está activo; `host_payment_confirmed` → `partner_050` (`kiesse_partner_payment_confirmed`); `host_checkin_reminder_v6` → `legacy_501` (`gap_no_050_template`, lacuna já conhecida). Para os outros 23 números testados (parceiros `publish` com telefone fora da allowlist + 1 sintético), os 3 templates resolvem `legacy_501` / `blocked_not_pilot`, igual ao comportamento com flag OFF.
   - **Limitação importante:** `KiessePartnerLegacyBridgeService` continua a ser um resolvedor puro sem chamadas a partir de `SendWhatsappBookingListen`, `SendWhatsappUpdateBookingListen` ou `WhatsappSendCheckinCheckoutReminders` (decisão da secção 5.31: zero alterações nos envios legados enquanto P3 OFF). Portanto o flag ON **não altera ainda o envio real**: os `host_*` continuam a sair pela `501` como antes, inclusive para o piloto. A não-duplicação efectiva exige ligar o resolvedor aos listeners (desenvolvimento) ou tratá-la na Fase 2.

5. **Invariantes finais:** `whatsapp_config = 0` no workspace Mbanji; `ai_configs.is_active = false`; fluxos: 4 P1 `draft`, 2 `archived`; `flow_runs = 0`, `automation_logs = 0`; `g_proxypay_sandbox = ""` (OFF), `g_proxypay_entity_id = "11367"`; **0** mensagens WhatsApp e **0** emails enviados; **P3 continua DESACTIVADO** e `mbanji.ao` permanece emissor único Meta.


### 5.37 Ajustes pré-Fase 2 no CRM e ligação piloto 050 nos listeners legados (22/12/2026)

Preparação final pré-Fase 2 aprovada pela gestão em 22/12/2026, segundo a regra permanente **CONFIGURAÇÃO PRIMEIRO**: os 3 ajustes no CRM foram feitos **só por configuração/dados existentes** (0 código); a ligação do resolvedor piloto `050` aos listeners legados é a **lacuna de desenvolvimento** já identificada na secção 5.36 (o resolvedor existia, mas nenhum listener o chamava), limitada ao piloto pela configuração existente (`kiesse_partner_legacy_050_pilot_enabled` + `kiesse_partners_v2_pilot_allowlist`, ambos editáveis e auditados no painel), sem números, regras ou destinos fixos no código.

1. **Backups prévios:**
   - CRM: `/workspace/mbanji-backups/crm-pre-fase2-adj-20261222.json` (fora do repositório) com as 3 linhas exactas de `flow_nodes` a alterar, os templates de handoff do espelho e o estado dos 6 fluxos.
   - `bc-cms`: `modules/Whatsapp/Listeners/SendWhatsappBookingListen.php.bak-20261222`, `modules/Whatsapp/Listeners/SendWhatsappUpdateBookingListen.php.bak-20261222`, `modules/Whatsapp/Services/Crm/KiessePartnerLegacyBridgeService.php.bak-20261222` (não existia `.bak-20261222` anterior destes ficheiros). Backups anteriores preservados.

2. **Ajustes de configuração no CRM (Supabase, workspace Mbanji):**
   - **Nó `handoff_anuncios`** (fluxo «Kiesse Parceiros — Boas-vindas e Autenticação», `draft`): removida a formulação ambígua «dados bancários e operações sensíveis exigem step-up obrigatório»; passa a dizer que os **dados bancários são geridos exclusivamente no portal web autenticado (`https://mbanji.ao/login`), nunca via WhatsApp**.
   - **Espelho de templates (`message_templates`):** a v1 `kiesse_commercial_handoff_alert` não estava registada no espelho (só o antigo `kiesse_handoff_alert`, mantido intacto). Adicionado `kiesse_commercial_handoff_alert_v2`: `Utility`, `pt_PT`, `APPROVED`, `meta_template_id = 1862374664801338`, cabeçalho de texto `Atendimento Mbanji`, corpo com as 5 variáveis (`*Canal:*`, `*Motivo:*`, `*Contexto:*`, `*Última questão:*`, `*Aceder ao painel:*`) e a frase final «Consulte o registo no painel autenticado para responder.», rodapé `Mbanji • Acompanhamento Comercial`, `kiesse_channel = all`, valores de exemplo fictícios. Nenhum template existente foi alterado ou apagado.
   - **Nós em rascunho:** removido o marcador «[Rascunho / modo sombra]» de `decisao_parceiro` («Kiesse Clientes — Descoberta, Pedido de Reserva e Pagamento») e `apos_aprovacao` («Kiesse Parceiros — Aprovação/Recusa de Reserva e Operação»). Verificação: **0** nós com «modo sombra». Os fluxos mantêm-se **4 `draft` / 2 `archived`**.

3. **Ligação do resolvedor piloto `050` nos listeners legados (`bc-cms`, commit local `48a0375`):**
   - `KiessePartnerLegacyBridgeService::routeLegacyHostNotification()` (novo método no resolvedor existente): normaliza números AO de 9 dígitos para `244XXXXXXXXX` (como os listeners) antes de comparar com a allowlist, chama `resolve()` e:
     - `partner_050` → envia **exclusivamente** pela WABA `050` (`WhatsappClient::forChannel('partners')`) com o template e parâmetros mapeados pelo resolvedor: `host_booking_created` → `kiesse_partner_new_booking` (5 parâmetros: primeiro nome do parceiro, serviço, início, fim, n.º da reserva) e `host_payment_confirmed` → `kiesse_partner_payment_confirmed` (4 parâmetros: n.º da reserva, serviço, datas, montante); devolve «tratado», pelo que o listener **não** envia o template legado nem o texto alternativo na `501`.
     - `skip_deduplicated` (`host_booking_created` com reserva `processing` e notificador de parceiros activo) → não envia nada (o `KiessePartnerNotifier` já avisa na `050`) e suprime a `501`.
     - `legacy_501` (flag OFF, fora da allowlist, template não mapeado) → devolve «não tratado» e o envio `501` segue **100% inalterado**.
   - `SendWhatsappBookingListen` e `SendWhatsappUpdateBookingListen`: o bloco legado de envio ao anfitrião só corre se o método acima devolver «não tratado». A notificação ao hóspede não foi alterada.
   - `host_checkin_reminder_v6` (`app/Console/Commands/WhatsappSendCheckinCheckoutReminders.php`) **não foi alterado** e continua na `501` (sem equivalente aprovado na `050`).
   - **Comportamento em falha (sem duplicação):** se as credenciais da `050` estiverem indisponíveis, a Meta rejeitar o envio ou ocorrer excepção durante o envio `050`, a falha é registada no log e **não há fallback para a `501`** (evita duplicado em caso de entrega `050` tardia/ambígua). Se ocorrer excepção antes de decidir (leitura de configuração/resolvedor), mantém-se o envio legado `501`.
   - **Reversão:** desligar `kiesse_partner_legacy_050_pilot_enabled` no painel repõe imediatamente o comportamento `501` para todos; em alternativa, restaurar os 3 `.bak-20261222`.

4. **Validação isolada (dry-run com `Http::fake`, listeners reais invocados em memória sobre a reserva de teste #1000130, 0 mensagens reais):**
   | Cenário | Chamadas `501` (host) | Chamadas `050` | Resultado |
   |---|---|---|---|
   | `BookingCreatedEvent`, `<parceiro piloto autorizado>` (9 dígitos como gravado), flag ON real | 0 | 1 (`kiesse_partner_new_booking`, 5 parâmetros válidos) | PASS |
   | `BookingCreatedEvent`, parceiro fora da allowlist, flag ON | 1 (`host_booking_created`, 8 parâmetros como antes) | 0 | PASS |
   | `BookingUpdatedEvent` (`paid`), `<parceiro piloto autorizado>`, flag ON real | 0 | 1 (`kiesse_partner_payment_confirmed`, 4 parâmetros válidos) | PASS |
   | `BookingUpdatedEvent` (`paid`), parceiro fora da allowlist, flag ON | 1 (`host_payment_confirmed`, como antes) | 0 | PASS |
   | `<parceiro piloto autorizado>`, flag OFF (override de teste no método partilhado, sem alterar a BD), `host_booking_created` e `host_payment_confirmed` | devolve «não tratado» → listener segue `501` | 0 | PASS |
   | `host_booking_created` `processing` + notificador activo, piloto, flag ON | 0 | 0 (deduplicado) | PASS |
   | `host_checkin_reminder_v6`, piloto, flag ON | `legacy_501` / `gap_no_050_template` | — | PASS |

   - `php -l`: 0 erros de sintaxe nos 3 ficheiros editados. Script temporário de dry-run removido após execução.
   - Observação pré-existente (não alterada): no template legado `host_payment_confirmed`, o parâmetro do código da reserva usa o valor devolvido por `$booking->code`.

5. **Invariantes finais:** `whatsapp_config = 0` no workspace Mbanji; `ai_configs.is_active = false`; fluxos 4 P1 `draft` / 2 `archived`; `8/8` automações internas ON; `flow_runs = 0`, `automation_logs = 0`; `kiesse_partner_legacy_050_pilot_enabled = "1"` (só `<parceiro piloto autorizado>`); `g_proxypay_sandbox = ""` (OFF), `g_proxypay_entity_id = "11367"`; **0** mensagens WhatsApp e **0** emails enviados; **P3 continua DESACTIVADO** e `mbanji.ao` permanece emissor único Meta.

### 5.38 Fase 2 — Cutover piloto do canal Parceiros 050: auditoria pré-cutover e HOLD controlado (22/12/2026)

Auditoria técnica rigorosa executada antes de virar o emissor do canal Parceiros `050` (`phone_number_id = 1421467607726047`, WABA `1540446234601654`), seguindo o runbook `docs/KIESSE_OPERACAO_E_ROLLBACK.md` e a regra **CONFIGURAÇÃO PRIMEIRO**.

**Decisão técnica: HOLD (não virar a chave ainda).** Nenhuma alteração foi feita em produção: `mbanji.ao` mantém-se como emissor único Meta nos canais `501` e `050`, `whatsapp_config = 0` no workspace Mbanji, `0` mensagens enviadas.

1. **Snapshot e reconciliação pré-cutover (leitura):**
   - Snapshot sanitizado guardado em `/workspace/mbanji-backups/pre-fase2-050-20261222.json` (fora do repositório, zero segredos/tokens).
   - Fila piloto `050` (`partner-pilot.sqlite`) 100% reconciliada: `inbox = 109` (`109 done`), `outbox = 110` (`110 sent`), `statuses = 225` (`110 sent`, `115 delivered`), heartbeat do `KiessePartnerWorker` activo (`09:02:02 WAT`), `5` reservas `unpaid` do parceiro piloto (`user_id = 7`).

2. **Avaliação dos 4 critérios obrigatórios (A–D):**
   - **Critério A (Isolamento `050` vs `501`) — PARCIAL:** confirmado via Meta Graph API (`GET /subscribed_apps`) que ambas as WABAs (`501` e `050`) estão subscritas à **mesma Meta App `1118464283946542` (`MbanjiWhassap`)** com webhook de aplicação único (`https://mbanji.ao/webhooks/whatsapp`). `GET /1421467607726047?fields=webhook_configuration` confirma ausência de `override_callback_uri`. Um override ao nível do `phone_number_id` `1421467607726047` isola o `050` sem tocar no `501`, **mas** redirecciona **todos** os remetentes do `050` (não apenas o piloto) para `crm.mbanji.ao` — pelo que exige primeiro o Critério C.
   - **Critério B (Emissor único garantido) — PRONTO (não accionado):** na `mbanji.ao`, o atendimento nativo de entrada do `050` é pausado de forma limpa desligando `KIESSE_PARTNER_PILOT_ENABLED=false` e pausando o cron `partner-worker.php` (rollback em `< 2 min`). Não foi accionado devido aos blockers de C e D.
   - **Critério C (Isolamento piloto no CRM e paridade funcional `050`) — BLOCKER:**
     1. **Sem gate de piloto no motor de entrada do CRM:** nem `dispatchInboundToFlows` (`src/lib/flows/engine.ts`) nem `dispatchInboundToAiReply` (`src/lib/ai/auto-reply.ts`) verificam allowlist piloto ou `kiesse_partner_identities`. Activar fluxos ou IA no CRM com o `050` ligado responderia a qualquer dos **22 parceiros não verificados** ou terceiros.
     2. **Sem paridade `Parceiros 2.0` no `KiesseBrain`:** `CrmBrainController::reply()` (`POST /api/kiesse/crm/reply`) invoca exclusivamente `AgentService::replyForCrm()` (Kiesse Clientes `501`), e não `KiessePartnerAgentService` (acesso contínuo A2, `PAINEL` uso único, regra bancária web-only, aprovação/recusa de reservas e handoff `504` v2). Além disso, os 2 fluxos P1 do `050` têm `trigger_type = "manual"` e `ai_configs` possui apenas 1 prompt genérico por workspace.
     3. **Restrição single-number em `auto-reply.ts`:** a consulta a `whatsapp_config` por `account_id` usa `.maybeSingle()`, o que exige routing por `phone_number_id` (ou workspaces separados) antes de coexistirem `050` e `501` na Fase 3.
   - **Critério D (Credenciais e webhook verificados) — PARCIAL:** `crm.mbanji.ao/api/health` responde `HTTP 200`, `GET /api/whatsapp/webhook` rejeita token inválido com `HTTP 403`, e as variáveis de ambiente necessárias (`META_APP_SECRET`, `ENCRYPTION_KEY`, `KIESSE_BRAIN_*`) existem no Hostinger; falta o registo `whatsapp_config` do `050` e o override de webhook na Meta (mantidos deliberadamente por configurar até fecho do Critério C).

3. **Lacunas exactas a fechar antes de re-executar a Fase 2 (Configuração Primeiro):**
   1. **Gate de piloto / parceiro verificado configurável no CRM (`wacrm`):** impedir execução automática de fluxos/IA no `050` para números fora da allowlist piloto / sem identidade activa em `kiesse_partner_identities`, com parâmetro editável no painel.
   2. **Bridge `KiesseBrain` multi-canal (`mbanji.ao` + `wacrm`):** encaminhar `phone_number_id = 1421467607726047` para `KiessePartnerAgentService` (preservando `AgentService` para `501`) e passar `phone_number_id` no payload da bridge, garantindo paridade 100% de Parceiros 2.0.
   3. **Só após (1) e (2) validados em dry-run:** criar registo `050` em `whatsapp_config`, pausar emissor nativo `050` na `mbanji.ao`, aplicar `override_callback_uri` no `phone_number_id` `1421467607726047` (sem tocar no `501`) e validar no telemóvel piloto.

4. **Invariantes finais confirmados:** `501` 100% intacto na `mbanji.ao`; `050` 100% operacional na `mbanji.ao`; `whatsapp_config = 0` no workspace Mbanji; `ai_configs.is_active = false`; fluxos 4 P1 `draft` / 2 `archived`; `8/8` automações internas ON; `g_proxypay_sandbox = ""` (OFF) e `g_proxypay_entity_id = "11367"`; **0** mensagens enviadas.

### 5.39 Desenvolvimento pré-cutover Fase 2: filtro piloto/parceiros verificados no CRM e ponte KiesseBrain multi-canal (22/12/2026)

Desenvolvimentos autorizados pela gestão para fechar os blockers identificados na secção 5.38, seguindo **CONFIGURAÇÃO PRIMEIRO** (parâmetros editáveis, validados, auditados e **desligados por omissão**). **Sem cutover:** P3 continua em **HOLD**, `whatsapp_config = 0` no workspace Mbanji, `501` e `050` 100% intactos na `mbanji.ao`, **0** mensagens enviadas.

1. **O que foi reutilizado por configuração vs. o que exigiu desenvolvimento:**
   - **Reutilizado por configuração:** `kiesse_partner_identities` (espelho read-only de parceiros verificados no CRM), `kiesse_partners_v2_enabled`, `kiesse_partners_v2_pilot_allowlist` (`<parceiro piloto autorizado>`), `kiesse_commercial_handoff_template_name = kiesse_commercial_handoff_alert_v2` e `config('kiesse_channels.partner_phone_number_id')` (`1421467607726047`).
   - **Lacunas reais desenvolvidas (ambas inertes/OFF por omissão):**
     1. **CRM (`hjmiguel/wacrm`, branch `kiesse/fase2-pilot-gates-050`, commit `af96cd2` — NÃO fundido em `main` para evitar deploy automático antes de aplicar a migração `083`):**
        - `supabase/migrations/083_kiesse_inbound_pilot_gates.sql`: tabelas `kiesse_inbound_pilot_gates` (`enabled DEFAULT false`, `require_verified_partner DEFAULT true`, `pilot_allowlist TEXT[] DEFAULT '{}'`, RLS por conta) e `kiesse_inbound_pilot_gate_audit` (trilha de auditoria), além de actualização da guarda `redeem_invitation`.
        - `src/lib/kiesse/inbound-pilot-gate.ts`: `evaluateInboundPilotGate()` — inerte quando desactivado, sem registo ou antes da migração (`42P01`); quando activado para um `phone_number_id`, valida `pilot_allowlist` e/ou registo activo não revogado em `kiesse_partner_identities` com comportamento *fail-closed* em erro.
        - `src/app/api/kiesse/pilot-gates/route.ts`: API `GET` (`agent`+) e `PATCH` (`admin`, validação estrita de `phone_number_id` e números, rate limit e gravação obrigatória em `kiesse_inbound_pilot_gate_audit`).
        - `src/app/api/whatsapp/webhook/route.ts`: aplica `evaluateInboundPilotGate()` antes de `dispatchInboundToFlows`, `resumeAwaitingReply`, `runAutomationsForTrigger` e `dispatchInboundToAiReply` (quando bloqueado, a mensagem fica visível na inbox sem disparar qualquer resposta automática) e passa `phoneNumberId` ao `dispatchInboundToAiReply`.
        - `src/lib/ai/auto-reply.ts`, `src/lib/flows/meta-send.ts` e `src/lib/ai/kiesse-bridge.ts`: resolução de `whatsapp_config` por `(account_id, phone_number_id)` (em vez de assumir número único por conta), guarda defensiva do filtro piloto em `dispatchInboundToAiReply`, e envio de `phone_number_id` no payload assinado da bridge `KiesseBrain`.
     2. **`mbanji.ao` (`bc-cms`, commit local `24814cb`, backups `.bak-20261222-gates`):**
        - `modules/Whatsapp/Services/Crm/KiesseSettingsManager.php`: novo parâmetro booleano auditado e validado `kiesse_crm_brain_partner_050_enabled` (**omissão `0` / OFF**).
        - `modules/Whatsapp/Controllers/CrmBrainController.php`: lê `phone_number_id` opcional no payload; quando corresponde a `1421467607726047` (`050`), exige `kiesse_crm_brain_partner_050_enabled = 1` (senão `HTTP 403 partner_brain_disabled`) e `KiesseSettingsManager::partnersV2EnabledFor($phone)` (senão `HTTP 403 partner_pilot_blocked`), encaminhando para `KiessePartnerAgentService::handle()` (paridade Parceiros 2.0: A2, `PAINEL` uso único, dados bancários web-only, reservas e handoff `504` v2) sem enviar nada directamente para a Meta. Quando `phone_number_id` é `501` ou omitido, mantém `AgentService::replyForCrm()` 100% inalterado.

2. **Testes automatizados e dry-run (0 envios reais):**
   - **`wacrm` (`kiesse/fase2-pilot-gates-050`):** `npx tsc --noEmit` (**0 erros**) e suite completa `npx vitest run` (**196/196 ficheiros**, **2 138/2 138 testes PASS**), incluindo `inbound-pilot-gate.test.ts`, `kiesse-bridge.test.ts` (encaminhamento de `phone_number_id`) e `auto-reply-kiesse.test.ts` (resolução multi-canal por `phone_number_id`, bloqueio de parceiro não verificado e permissão do `<parceiro piloto autorizado>`).
   - **`mbanji.ao` (`CrmBrainController` com `Http::fake()` e transacção SQL revertida — 0 alterações na BD, 0 envios):**
     - `050` com flag OFF por omissão → `HTTP 403 partner_brain_disabled` (**PASS**).
     - `050` com flag ON em transacção revertida + parceiro não verificado → `HTTP 403 partner_pilot_blocked` (**PASS**).
     - `050` com flag ON + `<parceiro piloto autorizado>` + `DADOS BANCARIOS` → `HTTP 200`, `channel = parceiros`, devolve mensagem web-only (`mbanji.ao/login`) (**PASS**).
     - `050` com flag ON + `<parceiro piloto autorizado>` + `PAINEL` → `HTTP 200`, `channel = parceiros`, gera link temporário de uso único `kiesse/parceiro/acesso/...` (revertido no rollback) (**PASS**).
     - `501` (`1257422020797773`) → continua a encaminhar para `AgentService::replyForCrm()` sem alterações (**PASS**).
     - `php -l`: 0 erros de sintaxe.

3. **Invariantes finais confirmados (cutover continua em HOLD):**
   - `whatsapp_config = 0` no workspace Mbanji; `ai_configs.is_active = false`; 4 fluxos P1 `draft`; `8/8` automações internas ON; `kiesse_crm_brain_partner_050_enabled = 0` (omissão OFF); `501` e `050` 100% operacionais na `mbanji.ao`; `g_proxypay_sandbox = ""` (OFF) e `g_proxypay_entity_id = "11367"`; **0** mensagens WhatsApp e **0** emails enviados.

### 5.40 Preparação de publicação pré-cutover Fase 2: migração do filtro piloto, deploy do CRM e parâmetros 050 (22/12/2026)

Preparação de publicação autorizada pela gestão em 22/12/2026, **sem cutover**. Regra **CONFIGURAÇÃO PRIMEIRO** aplicada: parâmetros existentes reutilizados; os novos parâmetros (filtro piloto no CRM e `kiesse_crm_brain_partner_050_enabled`) já tinham sido desenvolvidos na secção 5.39 por não existir equivalente.

1. **Backups prévios (fora do repositório, sem segredos):**
   - `/workspace/mbanji-backups/crm-pre-prep-540-20261222.json` (estado `whatsapp_config`, `ai_configs`, fluxos, automações, `kiesse_partner_identities`, definição anterior de `redeem_invitation`; tabelas do filtro ainda inexistentes).
   - `/workspace/mbanji-backups/mbanji-pre-prep-540-20261222.json` (49 definições `kiesse_*` + ProxyPay, segredos redigidos).
   - `crm.mbanji.ao`: `hbuilds/config/.env.bak-20261222-prep540` (cópia do ficheiro de ambiente antes da alteração). Backups anteriores preservados.

2. **Migração do filtro piloto no Supabase `wacrm`:**
   - A primeira aplicação falhou com erro de sintaxe: o corpo de `redeem_invitation` no ficheiro tinha sido gravado  em vez de `$`). A transacção foi revertida integralmente (tabelas não criadas, função inalterada). Corrigido na branch (commit `98d982c`), validado em dry-run com `ROLLBACK`.
   - **Renumeração:** a migração `083_kiesse_inbound_pilot_gates.sql` foi renumerada para **`084_kiesse_inbound_pilot_gates.sql`**, porque o número `083` já é usado por `083_kiesse_partner_directory.sql` na PR #18 (rascunho, tabelas diferentes).
   - Aplicada com sucesso: `kiesse_inbound_pilot_gates` e `kiesse_inbound_pilot_gate_audit` criadas, RLS activo, `authenticated` apenas `SELECT`; `enabled` nasce `false`, `require_verified_partner` `true`, `pilot_allowlist` `{}`; `0` linhas iniciais. `redeem_invitation` passa a incluir `kiesse_channel_handoffs`, `kiesse_partner_identities` e as duas tabelas novas (guarda apenas mais restritiva).

3. **Publicação no CRM (`main` de `hjmiguel/wacrm`):**
   - Antes da publicação: `npx tsc --noEmit` 0 erros; `npx vitest run` **196/196 ficheiros, 2 138/2 138 testes PASS**. Revisão do diff: sem linha de gate (ou com `enabled = false`) o resultado é `allowed / gate_disabled`; a resolução por `phone_number_id` só filtra quando o webhook fornece o `phone_number_id` (sempre fornecido) e cada conta tem no máximo uma linha por número.
   - A criação de PR pela ferramenta abriu um formulário interactivo que não foi submetido; como `main` era ancestral directo da branch, o conteúdo exacto da branch (`e6a6c61`) foi publicado em `main` por commit `a9b60a7` (árvore idêntica à da branch, `git diff` = 0).
   - Deploy automático Hostinger concluído (`Deployment completed`, versão `01a29ce1`, processo reiniciado às `09:33:56 WAT`). Verificação: `/api/health` `HTTP 200` `{"status":"ok"}`; `/api/kiesse/pilot-gates` passou de `404` para `401` (rota nova presente, exige autenticação); webhook CRM `GET` com token inválido `403`, `POST` sem assinatura `401`; código do filtro presente no build.

4. **Filtro do `050` configurado:** linha para o workspace Mbanji, `phone_number_id = 1421467607726047`, `channel_label = Parceiros 050`, **`enabled = true`**, `require_verified_partner = true`, `pilot_allowlist` apenas com o `<parceiro piloto autorizado>` (1 número). Auditoria registada em `kiesse_inbound_pilot_gate_audit` (1 linha). `enabled = true` não afecta tráfego actual: o CRM não recebe eventos do `050` (`whatsapp_config` do workspace Mbanji = 0 linhas; webhook Meta do `050` continua `https://mbanji.ao/webhooks/whatsapp`), e o único número hoje ligado ao CRM (conta de teste independente) não tem linha de filtro.

5. **Parâmetros na `mbanji.ao` e no CRM:**
   - `kiesse_crm_brain_partner_050_enabled`: `""` → `"1"` via `KiesseSettingsManager::updateSettingWithAudit` (auditoria `kiesse_setting_audit_logs` id `50`, `09:33:16 WAT`).
   - `KIESSE_BRAIN_PHONE_NUMBER_IDS` no `crm.mbanji.ao`: acrescentado `1421467607726047` (passa a conter o número de teste existente + `050`; o `501` não está e não foi incluído). **Pendente:** o ficheiro `hbuilds/config/.env` foi actualizado, mas o processo Node usa as variáveis do painel Hostinger (confirmado: só esta chave difere entre processo e ficheiro). A API do painel só permite substituir o conjunto completo de variáveis, o que exigiria reenviar todos os segredos; não foi feito. Reinício do processo pedido, mas o valor em execução continua o anterior. Impacto actual: nenhum (o CRM não recebe o `050`). Tem de ficar resolvido antes do cutover.

6. **Dry-run (0 envios):**
   - Filtro (simulação SQL da mesma regra de `evaluateInboundPilotGate` sobre a linha real + testes Vitest da secção 5.39): `050` piloto → permitido; `050` piloto em formato 9 dígitos → permitido; `050` parceiro não verificado sintético → `blocked_not_in_pilot_allowlist`; `050` terceiro sintético → bloqueado; `501` e conta de teste → `allowed (gate_disabled)`. `kiesse_partner_identities` activas = 1.
   - `mbanji.ao` `CrmBrainController` (flag real `1`, `Http::fake`, transacção revertida): `050` piloto `MENU` → `HTTP 200`, `channel = parceiros`, **mas `replies = 0`**; `050` piloto `DADOS BANCARIOS` → `HTTP 200`, web-only `mbanji.ao/login`; `050` não verificado → `HTTP 403 partner_pilot_blocked`; `501` e pedido sem `phone_number_id` → `AgentService::replyForCrm()` inalterado. `outbound_http_attempts = 0`.
   - **Nova lacuna detectada:** `KiessePartnerAgentService::handle()` devolve o `MENU` como mensagem `type = "list"` (lista interactiva), e `CrmBrainController::replyForPartner050()` só converte `text`, `buttons` e `interactive`; as listas são descartadas e o CRM ficaria sem resposta. Também falta confirmar que botões/listas chegam ao parceiro como interactivos (o CRM só recebe texto) e o `interactive_id` dos toques. Correcção necessária antes do cutover.

7. **Invariantes finais (cutover continua em HOLD):** `whatsapp_config` do workspace Mbanji = `0`; `ai_configs` OFF; fluxos 4 P1 `draft` / 2 `archived`; 8/8 automações internas ON; webhook Meta do `050` e do `501` = `https://mbanji.ao/webhooks/whatsapp` (sem override); `KIESSE_PARTNER_PILOT_ENABLED = true` (emissor nativo `050` activo); fila `050` `inbox 109 done`, `outbox 110 sent`; ProxyPay `g_proxypay_sandbox = ""`, entidade `11367`; **0** mensagens WhatsApp e **0** emails enviados.


### 5.41 Correcção da ponte 050 para listas, botões e toques do parceiro (22/12/2026)

Correcção autorizada pela gestão em 22/12/2026 às `09:39 WAT`, **sem cutover**. Regra **CONFIGURAÇÃO PRIMEIRO**: reutilizados o `KiessePartnerAgentService`, os emissores interactivos já existentes no CRM (`engineSendInteractiveButtons` / `engineSendInteractiveList`), o `interactive_reply_id` já guardado pelo webhook e o filtro piloto por canal; só foi desenvolvida a lacuna de transporte.

1. **Lacuna (secção 5.40):** a ponte `CrmBrainController` descartava as respostas `type = list` do agente de Parceiros (incluindo o `MENU`) e convertia os botões em texto; o CRM só aceitava respostas `type = text` e só enviava texto; o webhook do CRM não encaminhava toques (`interactive`) para a ponte, e o CRM não enviava `interactive_id`.

2. **Backups:** `modules/Whatsapp/Controllers/CrmBrainController.php.bak-20261222-bridge` (`mbanji.ao`); no CRM, `<ficheiro>.bak-20261222-bridge` para `webhook/route.ts`, `auto-reply.ts`, `kiesse-bridge.ts` e `meta-send.ts` (cópias locais, não versionadas). Backups anteriores preservados.

3. **`mbanji.ao` (`bc-cms`), commit local `bd4abeb`:**
   - `CrmBrainController::replyForPartner050()` passa a devolver `buttons` e `list` com a estrutura nativa (`items[{id,title,description}]`, `button`, `section`), com os limites da Meta (lista até 10 linhas, título 24; botões até 3, título 20) e `fallback_text` em texto simples. Sem itens válidos, volta a texto.
   - Um toque sem texto (`interactive_id` presente) passa a ser aceite apenas no canal `050`; no `501` continua `HTTP 422 invalid_payload`. O `interactive_id` já era lido e entregue a `KiessePartnerAgentService::handle($phone, $text, $interactiveId, $wamid)`, igual ao worker nativo.
   - O ficheiro está no código servido pela `mbanji.ao`; o caminho `501` não foi alterado.

4. **CRM (`wacrm`), branch `kiesse/fase2-bridge-interactive-050` (commits `f984af6`, `d004086`; árvore igual à local). Não publicado em `main`:**
   - `kiesse-bridge.ts`: aceita `buttons`/`list` apenas quando a resposta vem marcada `channel = parceiros`; envia `interactive_id` só quando existe (pedidos de texto mantêm o mesmo corpo).
   - `auto-reply.ts`: envia listas e botões pelos emissores interactivos existentes, usando o `phone_number_id` do canal; toques só seguem para a ponte se o canal tiver filtro piloto **activo** com `require_verified_partner = true` (configuração actual do `Parceiros 050`); nos outros canais os toques continuam ignorados. O texto do toque é o título da opção, como no worker nativo.
   - `webhook/route.ts`: oferece à resposta automática os toques de botão/lista (`type = interactive`). Toques de resposta rápida de template (`type = button`) mantêm o tratamento anterior.
   - `meta-send.ts`: `phoneNumberId` opcional nos emissores interactivos.
   - Motivo para ficar em branch: publicar em `main` dispara deploy automático do CRM; a alteração é inerte enquanto o CRM não receber o `050`, mas a publicação fica para decisão da gestão.
   - Verificação: `tsc --noEmit` 0 erros; `vitest` **197/197 ficheiros, 2 147/2 147 testes PASS** (inclui 9 testes novos).

5. **Dry-run (0 envios WhatsApp; transacções revertidas; envios para a Graph API/ProxyPay bloqueados por simulação HTTP; chamadas ao modelo de IA permitidas):**
   - Piloto `MENU` → `HTTP 200`, `list` com 8 opções (`kiesse_partner_v2:menu_*`), botão `Ver opções`; estrutura igual ao nativo.
   - Piloto `PAINEL` → `HTTP 200`, texto com link temporário do painel; igual ao nativo.
   - Piloto `DADOS BANCARIOS` → `HTTP 200`, texto web-only (`mbanji.ao/login`); igual ao nativo.
   - Toque na lista `menu_reservas` → reservas do parceiro; toque `menu_painel` sem texto → link do painel; `RESERVAS` → reservas. Estrutura igual ao nativo.
   - Toque `menu_ajuda` → texto de ajuda; o tipo coincide com o nativo, o texto varia por ser resposta gerada por IA.
   - Botões: sem reservas pendentes do piloto não houve resposta real com botões; a conversão de `buttons` foi validada com o próprio código da ponte (ids preservados, máximo 3, itens inválidos removidos).
   - Parceiro não verificado `MENU` e toque → `HTTP 403 partner_pilot_blocked`.
   - `501` texto e sem `phone_number_id` → `AgentService::replyForCrm()` inalterado; `501` sem texto → `422`.
   - Envios WhatsApp/externos bloqueados = 0. Uma primeira passagem bloqueou também o modelo de IA e por isso `menu_reservas`/`RESERVAS` devolveram a mensagem de indisponibilidade; repetida com o modelo permitido, o resultado foi o correcto.

6. **Invariantes:** `whatsapp_config` sem linha `050` (única linha: número de teste); filtro `Parceiros 050` activo com 1 número piloto; `kiesse_crm_brain_partner_050_enabled = 1`; `KIESSE_PARTNER_PILOT_ENABLED = true`; fila nativa `050` `inbox 109 done`, `outbox 110 sent`; ProxyPay `g_proxypay_sandbox` vazio (OFF), entidade `11367`; `main` do CRM continua `a9b60a7`; variáveis do painel Hostinger não alteradas; **0** WhatsApp e **0** emails enviados.

7. **Falta antes do cutover piloto do `050`:** publicar a branch do CRM (decisão da gestão); incluir `1421467607726047` em `KIESSE_BRAIN_PHONE_NUMBER_IDS` no processo em execução (painel Hostinger, decisão da gestão); aprovação explícita do cutover; pausar o emissor nativo do `050`, criar a linha `050` em `whatsapp_config`, definir `override_callback_uri` só no `050`; teste ponta-a-ponta com o piloto (`MENU`, toque, `PAINEL`, dados bancários web-only, aprovar/recusar reserva). Toques de resposta rápida de template no `050` continuam sem seguir para a ponte (igual ao comportamento anterior do CRM).


### 5.42 Publicação no CRM da correcção da ponte 050 (listas, botões e toques) (22/12/2026)

Publicação autorizada pela gestão em 22/12/2026 às `09:49 WAT`, **sem cutover**.

1. **Verificações antes de publicar:**
   - `main` de `hjmiguel/wacrm` continuava em `a9b60a7`, ancestral directo da branch `kiesse/fase2-bridge-interactive-050` (`d004086`).
   - Na branch: `tsc --noEmit` 0 erros; `vitest` **197/197 ficheiros, 2 147/2 147 testes PASS**.
   - Comportamento actual inalterado enquanto o CRM não receber o `050`: o único número ligado ao CRM é o número de teste (`whatsapp_config` = 1 linha, conta de teste), que não tem filtro piloto; nesse canal os toques continuam a ser ignorados (a verificação do canal de parceiros exige filtro activo com `require_verified_partner`, e falha fechada). Pedidos de texto mantêm o mesmo corpo ( `interactive_id` só é enviado quando existe) e respostas de texto seguem o mesmo envio. Listas/botões só são aceites quando a resposta da ponte vem marcada `channel = parceiros`, o que só acontece para o `050`.

2. **Publicação em `main`:** conteúdo da branch publicado em dois commits, sem force-push e em avanço directo a partir de `a9b60a7`: `07147eb` e **`0330133`**. Árvore de `main` idêntica à da branch `d004086`.

3. **Deploy automático Hostinger:** versão `01a29cf1-99b7` a partir de `main`, commit `0330133`, `Deployment completed` (cerca de `09:52 WAT`). O build publicado contém o código novo da ponte (literais `interactive_id` e `fallback_text` presentes; ausentes na versão anterior `01a29ce1`).
   - `GET https://crm.mbanji.ao/api/health` → `HTTP 200` `{"status":"ok","database":"ok"}`.
   - Webhook CRM: `GET` com token inválido → `403`; `POST` sem assinatura → `401`; `POST` com assinatura inválida → `401`.
   - Nota: os pushes da branch de documentação geram deploys de *preview* no Hostinger (`preview attached`), sem substituir a versão de produção.

4. **Invariantes:** `whatsapp_config` do workspace Mbanji = `0` (sem linha `050`); webhooks Meta do `050` e do `501` = `https://mbanji.ao/webhooks/whatsapp` (sem override, leitura Graph API); `KIESSE_PARTNER_PILOT_ENABLED = true` (emissor nativo `050` activo); fila nativa `050` `inbox 109 done`, `outbox 110 sent`; `kiesse_crm_brain_partner_050_enabled = 1`; ProxyPay `g_proxypay_sandbox` vazio (OFF), entidade `11367`; `KIESSE_BRAIN_PHONE_NUMBER_IDS` e variáveis do painel Hostinger não alterados; **0** WhatsApp e **0** emails enviados.

5. **Falta antes do cutover piloto do `050`:** incluir `1421467607726047` em `KIESSE_BRAIN_PHONE_NUMBER_IDS` no processo em execução do CRM (painel Hostinger, decisão da gestão); aprovação explícita do cutover; pausar o emissor nativo do `050`, criar a linha `050` em `whatsapp_config` do workspace Mbanji e definir `override_callback_uri` apenas no `050`; teste ponta-a-ponta com o piloto (`MENU`, toque, `PAINEL`, dados bancários web-only, aprovar/recusar reserva). Toques de resposta rápida de template no `050` continuam sem seguir para a ponte.


### 5.43 Variáveis de ambiente do CRM: conjunto completo aplicado a partir do ficheiro de configuração, com o 050 em `KIESSE_BRAIN_PHONE_NUMBER_IDS` (22/12/2026)

Alteração de configuração autorizada pela gestão em 22/12/2026 às `10:52 WAT`: substituir o conjunto completo de variáveis de ambiente do `crm.mbanji.ao` a partir do ficheiro de configuração do servidor, com reinício do CRM, **sem cutover**. **Configuração apenas; não houve desenvolvimento nem alteração de código.**

1. **Configuração Primeiro:** o reconhecimento do canal Parceiros `050` pela ponte do CRM já existe como parâmetro (`KIESSE_BRAIN_PHONE_NUMBER_IDS`, lista de `phone_number_id` lida em tempo de execução por `process.env`). A lacuna era apenas o valor carregado pelo processo em execução, que ainda vinha do conjunto anterior do painel Hostinger. Resolvida por configuração, sem código.

2. **Backups antes da alteração:**
   - Servidor: `hbuilds/config/.env.bak-20261222-env050` (permissões `600`, idêntico ao `.env` anterior).
   - Cópia local do `.env` anterior e lista dos nomes das chaves do painel antes da alteração (permissões `600`). Nenhum valor foi registado.

3. **Comparação de chaves (apenas nomes):** painel Hostinger = `39` chaves; ficheiro de configuração = `39` chaves; chaves do painel ausentes do ficheiro = `0`; chaves do ficheiro ausentes do painel = `0`; valores vazios no ficheiro = `0`. Aspas envolventes removidas ao montar o conjunto. Como nenhuma chave seria apagada, a substituição foi considerada segura.

4. **Substituição:** conjunto completo das `39` variáveis enviado pela API Hostinger (substituição integral) às `10:54 WAT`; resposta `Request accepted`. Depois: painel continua com as mesmas `39` chaves (nenhuma removida, nenhuma acrescentada). O Hostinger reescreveu o `.env` do servidor às `10:54 WAT`, apenas com alteração do estilo de aspas em 3 chaves `KIESSE_HANDOFF_*`; os valores das `39` chaves ficaram iguais aos do backup (comparação sem mostrar valores).
   - Reinício confirmado: `tmp/restart.txt` actualizado às `10:54 WAT`; processo `next-server` iniciado às `10:55 WAT`. Versão de produção inalterada: `01a29cf1-99b7` (`main` `0330133`). Não foi necessário novo build: a variável é lida em tempo de execução e não é `NEXT_PUBLIC_*`.

5. **Verificação do 050 no processo em execução:** leitura directa do ambiente do processo `next-server` em execução (`/proc/<pid>/environ`), mostrando apenas contagens e presença: `KIESSE_BRAIN_PHONE_NUMBER_IDS` contém `2` identificadores, incluindo `1421467607726047` = **sim**. As `39` chaves do ficheiro estão presentes e não vazias no processo. Nenhuma mensagem foi enviada para esta verificação.

6. **Verificação do serviço:** `GET /login` → `200`; `GET /api/health` → `200` (`status ok`, `database ok`); webhook CRM `GET` com token de verificação inválido → `403`; `POST` sem assinatura → `401`; `POST` com assinatura inválida → `401` (igual ao comportamento anterior; registo `[webhook] rejected request with invalid signature`).

7. **Invariantes (sem cutover):** `whatsapp_config` do workspace Mbanji = `0` (total `1`, número de teste); webhooks Meta do `050` (`1421467607726047`) e do `501` (`1257422020797773`) = `https://mbanji.ao/webhooks/whatsapp`, sem `override_callback_uri` (leitura Graph API); `KIESSE_PARTNER_PILOT_ENABLED = true` e `partner-worker.php` em execução pelo cron (emissor nativo `050` activo); fila nativa `050` `inbox 109`, `outbox 110`, `statuses 225`; `kiesse_crm_brain_partner_050_enabled = 1`; `ai_configs` do workspace Mbanji inactivo; fluxos `4 draft` / `2 archived`; ProxyPay `g_proxypay_sandbox` vazio (OFF), entidade `11367`; mensagens no CRM desde `09:50 WAT` = `0` (última mensagem registada às `08:25 WAT`); **0** WhatsApp e **0** emails enviados. Número de produção Kiesse Clientes não tocado; envio automático do CRM não activado.

8. **Falta antes do cutover piloto do `050`:** aprovação explícita do cutover pela gestão; pausar o emissor nativo do `050` (`KIESSE_PARTNER_PILOT_ENABLED=false` e cron `partner-worker.php`), criar a linha `050` em `whatsapp_config` do workspace Mbanji e definir `override_callback_uri` apenas no `050`; teste ponta-a-ponta com `<parceiro piloto autorizado>` (`MENU`, toque numa opção, `PAINEL` de uso único com repetição bloqueada, dados bancários apenas via portal web, aprovar/recusar reserva, handoff para o comercial com a apresentação v2). Toques de resposta rápida de template no `050` continuam sem seguir para a ponte.


### 5.44 Aplicação das propostas da auditoria de templates, UX e menus Kiesse (22/12/2026)

Alterações autorizadas pela gestão em 22/12/2026 (11:48 WAT), **sem cutover do 050**, sem edição/submissão de templates na Meta e sem envio de qualquer mensagem WhatsApp ou email.

1. **Configuração Primeiro — inventário e parâmetros expostos no painel:**
   - **Configuração existente inventariada:** painel `Admin -> Settings -> Whatsapp Settings` (`KiesseSettingsManager` + `kiesse_setting_audit_logs`) já gere templates por função, allowlists piloto, TTLs e texto de «Próximos passos».
   - **Novos parâmetros editáveis expostos no painel** (com validação, permissões administrativas e auditoria em `kiesse_setting_audit_logs`):
     - `kiesse_partner_menu_header` (omissão: `Kiesse Parceiros · Mbanji`, máx. 60 caracteres);
     - `kiesse_partner_menu_footer` (omissão: `Mbanji · Kiesse Parceiros`, máx. 60 caracteres);
     - `kiesse_partner_welcome_text` (texto opcional de boas-vindas de parceiros verificados, suporta `{nome}`, máx. 500 caracteres, sem menção a sessão de 15 minutos);
     - `kiesse_partner_cta_buttons_enabled` (booleano, omissão: `1` — botões CTA URL em mensagens de sessão);
     - `kiesse_client_menu_buttons_enabled` (booleano, omissão: `0` — desligado por omissão para zero risco em clientes reais do 501);
     - `kiesse_client_menu_pilot_allowlist` (allowlist E.164 opcional para piloto do menu de 3 botões no 501);
     - `kiesse_client_menu_fallback_threshold` (inteiro 1–5, omissão: `2` — limiar de mensagens consecutivas não entendidas para fallback no 501).

2. **P1 — Correcções prioritárias aplicadas:**
   - **P1.1 Número legível da reserva (`id`) nos 5 templates legados do 501:** substituído `booking->code` (hash hexadecimal de 32 caracteres) por `(string) $booking->id` em `booking_created`, `payment_confirmed`, `host_payment_confirmed` (e fallback de texto), `host_checkin_reminder_v6` e `payment_pending`. Os textos aprovados na Meta não foram editados.
   - **P1.2 Boas-vindas WhatsApp após registo (`kiesse_welcome_enabled = 1`, `kiesse_welcome_template` vazio):** verificado que nenhum dos 45 templates aprovados nas WABAs 501 e 050 é adequado para boas-vindas gerais de registo (1 parâmetro: primeiro nome). Opção mantida intacta sem desligar nem criar template; opções documentadas para decisão da gestão (aprovar template dedicado `kiesse_user_welcome` ou desligar a opção no painel).
   - **P1.3 Remoção de «A sessão é válida por 15 minutos» e normalização PT-AO/PT-PT:** removida a frase contraditória com o acesso contínuo A2 na boas-vindas de parceiros verificados; normalizada a marca para `Kiesse Parceiros` (sem «2.0») e rodapé único `Mbanji · Kiesse Parceiros`; corrigidos acentos e termos brasileiros em respostas determinísticas de parceiros e no serviço de clientes.
   - **P1.4 Carrossel «Ver opção» (`<parceiro piloto autorizado>`):** confirmado por leitura de código (`KiesseQuoteViewerController.php`, `QuoteViewerCarousel.php`, `quote-viewer.blade.php`) que `/kiesse/cotacao/{token}` permanece estritamente só de leitura (P1.V: sem botão de reserva, sem checkout e sem widget WhatsApp clicável). Nenhuma mensagem enviada.

3. **P2 — Melhorias visuais e de interacção aplicadas/preparadas:**
   - **P2.5 Menu de Parceiros em 4 secções com pendentes no topo:** `Prioridade` (`Pedidos pendentes (N)` com contagem real de reservas em `processing` do parceiro), `Reservas` (`Próximas reservas`), `Anúncios` (`Anúncios e calendário`, `Preços e tarifas`) e `Conta` (`Receitas`, `Aceder ao painel`, `Apoio ao parceiro`) — 7 linhas no total (limite Meta: 10), com cabeçalho e rodapé configuráveis no painel. Suportado no emissor nativo (`KiessePartnerWorker`), na ponte CRM (`CrmBrainController`) e no cliente WhatsApp (`WhatsappClient::sendInteractiveSectionedList`), com fallback automático para texto simples.
   - **P2.6 Botões CTA URL em mensagens de sessão (janela de 24 h):** `PAINEL` (`Abrir o painel` com ligação temporária de uso único), `DADOS BANCÁRIOS` (`Abrir a Mbanji` → portal web autenticado; regra permanente de dados bancários exclusivamente via web mantida), e aprovação de reserva com Referência Multicaixa em janela aberta (`Ver a minha reserva` + estrutura limpa). Fallback automático para texto em caso de rejeição Meta.
   - **P2.7 Menu inicial de 3 botões e fallback no Clientes 501 (preparado, NÃO activado):** desenvolvido em `AgentService.php` (`Pesquisar e reservar`, `Consultar reserva` — ajustado a 17 caracteres para cumprir o limite de 20 caracteres da Meta — e `Falar com a equipa`) e fallback após `N` mensagens consecutivas não entendidas (omissão: `2`). Mantido **desligado por omissão** (`kiesse_client_menu_buttons_enabled = 0`) para evitar qualquer impacto nos clientes reais do 501 antes de validação explícita da gestão ou teste em allowlist piloto.

4. **Propostas de templates v2 preparadas (sem submeter à Meta):**
   - Guardadas em ficheiro local de auditoria (`propostas_templates_v2.md`) para revisão da gestão: `kiesse_partner_payment_confirmed_v2`, `kiesse_partner_new_booking_v2`, `kiesse_partner_checkin_reminder` (050), `kiesse_partner_payment_expired_v2`, `kiesse_booking_approved_multicaixa_v2`, `kiesse_payment_expiring_reminder_v2`, `kiesse_payment_expired_cancelled_v2` e opção `kiesse_user_welcome`.

5. **Ficheiros alterados e backups (`.bak-20261222-tpl`):**
   - 14 ficheiros alterados em `bc-cms` (`SendWhatsappBookingListen.php`, `SendWhatsappUpdateBookingListen.php`, `WhatsappSendCheckinCheckoutReminders.php`, `WhatsappSendPaymentFollowups.php`, `WhatsappClient.php`, `SettingClass.php`, `KiesseSettingsManager.php`, `whatsapp.blade.php`, `KiessePartnerAgentService.php`, `PartnerReservationCommands.php`, `KiessePartnerWorker.php`, `CrmBrainController.php`, `KiesseClientDecisionNotifier.php`, `AgentService.php`), todos com backup prévio `.bak-20261222-tpl` confirmado no servidor.

6. **Verificações efectuadas:**
   - `php -l` sem erros nos 13 ficheiros PHP alterados; compilação Blade + `php -l` sem erros em `whatsapp.blade.php`.
   - Teste *dry-run* em memória (sem envios): boas-vindas sem «15 minutos», menu em 4 secções (7 linhas) com `Pedidos pendentes (N)` no topo, `kiesse_client_menu_buttons_enabled = 0`.
   - `GET https://mbanji.ao/` → `HTTP 200`.

7. **Invariantes preservados:**
   - Sem cutover do `050`; emissor nativo `050` e cron não pausados; webhooks, `override_callback_uri` e `whatsapp_config` intactos; nenhum template criado, editado, submetido ou apagado na Meta; **0** WhatsApp e **0** emails enviados; envio automático do CRM não activado; `g_proxypay_sandbox` e entidade `11367` intactos; canal Clientes `501` na Meta não tocado.


### 5.45 Seguimento proactivo de venda no WhatsApp Clientes 501 — preparado e desligado (22/12/2026)

Pedido da gestão em 22/12/2026 (13:12 WAT): «Seguimento da venda, ser proactivo não relativo» — quando um cliente pede algo no WhatsApp de Clientes `501` e deixa de responder, a Kiesse deve retomar a conversa como um vendedor. Indicações seguintes (13:13 WAT): primeiro contacto aos **5 minutos** sem resposta (parâmetro em minutos, mínimo 5, omissão 5); segundo e último contacto às **24 horas**; o primeiro seguimento deve disparar também depois de o cliente receber opções/resultados (carrossel, cotação, lista), não só depois de proposta formal. Referência de tom: pergunta curta que retoma o interesse, oferta concreta para avançar e botões. Tudo **desligado por omissão**, **sem agendamento** e **sem envios**.

1. **Configuração Primeiro — inventário:**
   - Já existia `kiesse:send-followups` (`KiesseLeadFollowups`): só leads WhatsApp em `proposal_sent`, lembretes fixos às 2 h e 24 h, exige `kiesse_followup_template` (vazio) e não está no agendamento. Mantido intacto.
   - `whatsapp:send-payment-followups` (lembrete de referência Multicaixa a expirar) existe, também fora do agendamento; não foi alterado.
   - Painel `Admin -> Settings -> Whatsapp Settings` já tinha validação central e auditoria (`KiesseSettingsManager`, `kiesse_setting_audit_logs`).
   - Pontos de paragem observados nas conversas do 501 (leitura): depois de opções/resultados/cotação; depois do resumo antes de confirmar o pedido; durante a qualificação (a Kiesse faz uma pergunta e o cliente não responde); depois do resumo do pedido à espera do parceiro; depois da aprovação à espera de pagamento. Os dois últimos já têm reserva criada e ficam fora deste seguimento (há fluxos próprios de expiração e de lembrete de pagamento).
   - Lacuna: nenhum mecanismo cobria paragens após opções/resultados nem prazos em minutos, nem mensagem de sessão com botões. Por isso foi desenvolvido código novo, com parâmetros no painel.

2. **Desenvolvido:**
   - `modules/Whatsapp/Services/KiesseSalesFollowupService.php`: selecciona conversas do 501 cuja última mensagem é da Kiesse e classifica o ponto de paragem (`opcoes_cotacao`, `resumo_confirmacao`, `qualificacao`). Exclui opt-out, atendimento humano, parceiros, conversas encaminhadas à equipa, quem já reservou/pagou, reservas em curso (`processing`/`unpaid`), conversas antigas e números fora da lista piloto.
   - 1.º contacto após o prazo em minutos contado desde a última mensagem da Kiesse; 2.º e último após o prazo em horas. Dentro da janela de 24 h desde a última mensagem do cliente: mensagem de sessão com 3 botões (`Continuar o pedido`, `Ver outras opções`, `Falar com a equipa`; todos ≤ 20 caracteres). Fora da janela: apenas template UTILITY configurado; com o template vazio não envia.
   - Idempotência: tabela nova `kiesse_sales_followup_log` com chave única (sessão, ciclo = última mensagem do cliente, passo). As mensagens de seguimento ficam no histórico com `kind = sales_followup` e não reiniciam o relógio de silêncio.
   - Comando `kiesse:sales-followup {--dry-run} {--show-texts}`, registado em `bootstrap/app.php`. Desligado, termina sem enviar nem escrever. **Não** foi acrescentado ao `Kernel` nem a cron.
   - Migração `database/migrations/2026_12_22_133000_create_kiesse_sales_followup_log.php` aplicada (tabela vazia).

3. **Parâmetros novos no painel (validação, permissões administrativas e auditoria):**
   - `kiesse_sales_followup_enabled` (omissão `0`); `kiesse_sales_followup_pilot_only` (omissão `1`); `kiesse_sales_followup_pilot_allowlist` (vazia = ninguém enquanto só piloto);
   - `kiesse_sales_followup_first_delay_minutes` (5–1440, omissão `5`); `kiesse_sales_followup_second_delay_hours` (1–168, omissão `24`, tem de ser posterior ao 1.º); `kiesse_sales_followup_max_reminders` (1–2, omissão `2`); `kiesse_sales_followup_max_age_hours` (1–168, omissão `24`, não retoma conversas paradas há mais tempo);
   - `kiesse_sales_followup_stages` (subconjunto de `opcoes_cotacao,resumo_confirmacao,qualificacao`; vazio = todos); `kiesse_sales_followup_template` (vazio) e `kiesse_sales_followup_template_lang` (`pt_PT`);
   - `kiesse_sales_followup_text_first`, `kiesse_sales_followup_text_second` (até 900 caracteres, só `{destino}`), `kiesse_sales_followup_novelty_text` (até 300 caracteres, opcional).
   - Nenhum destes parâmetros foi gravado: todos usam os valores por omissão (seguimento desligado).

4. **Testes (sem envios):**
   - Comando real desligado: «Seguimento proactivo desligado… nenhuma mensagem enviada».
   - `--dry-run` com a configuração real: 0 candidatos (lista piloto vazia).
   - Avaliação em memória ignorando a lista piloto: 2 candidatos (1.º contacto, modo sessão, ponto `opcoes_cotacao`); restantes ignorados por opt-out, atendimento humano, parceiro, encaminhamento à equipa, reserva em curso, conversa antiga, fora da janela sem template ou sem pedido identificado.
   - Limite temporal verificado: a +3 min não é candidato; a +5 e +6 min é candidato ao 1.º contacto.
   - Simulação de envio com emissor falso dentro de transacção revertida: 1.ª execução 2 envios simulados com 3 botões; 2.ª execução imediata 0 (sem duplicados); às +24 h, sem template, nada; com template hipotético, 2.º contacto por template. Após reversão: 0 linhas de parâmetros, 0 linhas de registo, histórico das sessões inalterado.
   - Validação: 4 min, 1441, texto não numérico rejeitados; 5 aceite; máximo de lembretes 3 rejeitado; marcador `{nome}` rejeitado; HTML removido.

5. **Frequência necessária para cumprir os 5 minutos:** o agendador do Laravel corre `kiesse:mirror-flush` a cada minuto (entregas cerca de 20–35 s após criação), pelo que uma execução por minuto daria o 1.º contacto entre 5 e cerca de 6 minutos. Nada foi agendado; para cumprir os 5 minutos faltaria acrescentar `kiesse:sales-followup` ao agendamento com frequência de um minuto, apenas após autorização da gestão.

6. **Sobras corrigidas (backups `.bak-20261222-sobras`):**
   - `SendWhatsappBookingListen.php`: texto de recurso ao anfitrião passa de «Código: <hash>» para «Reserva #<id>».
   - `PartnerReservationCommands.php`: «Identidade de parceiro verificada por 15 minutos.» passa a «Identidade de parceiro verificada.» (lógica inalterada).
   - `KiesseSiteBookingNotificationService.php`: aviso WhatsApp ao cliente de reserva feita no site mostrava «#<id> (<hash>)»; passa a mostrar só «#<id>».

7. **Template de seguimento proposto:** preparado em ficheiro local para revisão da gestão; não criado nem submetido à Meta.

8. **Verificações:** `php -l` sem erros em todos os ficheiros alterados; `GET https://mbanji.ao/` → `HTTP 200`.

9. **Invariantes:** seguimento desligado e não agendado; 0 mensagens WhatsApp enviadas; nenhum template criado/submetido na Meta; sem cutover do `050`; webhooks, `whatsapp_config`, flags de piloto, `g_proxypay_sandbox`, entidade `11367` e canal `501` na Meta intactos; envio automático do CRM não activado; cotação `/kiesse/cotacao/{token}` continua só de leitura (P1.V).

### 5.46 Seguimento proactivo de venda (Clientes 501) — ponte configurável no CRM, execução 1/min e activação global (22/12/2026)

Com autorização expressa da gestão às 13:41–13:42 WAT (22/12/2026) para expor os parâmetros editáveis no CRM mantendo o envio na `mbanji.ao` pelo canal Clientes 501 e **activar o seguimento para todos os clientes** (`enabled=1`, `pilot_only=0`):

1. **Inventário prévio (Configuração Primeiro):**
   - **mbanji.ao:** já existiam o serviço `Modules\Whatsapp\Services\KiesseSalesFollowupService`, o comando `kiesse:sales-followup`, a tabela idempotente `kiesse_sales_followup_log`, os 13 parâmetros em `KiesseSettingsManager::SALES_FOLLOWUP_KEYS` (com validação e auditoria em `kiesse_setting_audit_logs`) e o formulário administrativo na `mbanji.ao`. O worker de 1/min (`~/.kiesse/partner-worker.php`) corria activamente via cron do hPanel (`partner-worker` + `kiesse:mirror-flush`), mas não invocava `kiesse:sales-followup` nem `schedule:run`.
   - **crm.mbanji.ao:** workspace Mbanji (`Clientes 501` e `Parceiros 050` em `kiesse_mirror_accounts` e `kiesse_agent_profiles`), sem ligação directa do 501 em `whatsapp_config` (apenas número de teste) e sem parâmetros ou painel para gerir o seguimento proactivo da `mbanji.ao`.
   - **Justificação do desenvolvimento mínimo:** configuração isolada no CRM não chegava porque o CRM não consegue enviar pelo 501 nem ler/escrever os parâmetros em `core_settings` da `mbanji.ao`. Para manter **fonte única de verdade** sem duplicar lógica nem dados, desenvolveu-se apenas a ponte HMAC mínima entre o CRM e a `mbanji.ao`.

2. **O que foi configurado na `mbanji.ao` (auditado em `kiesse_setting_audit_logs`):**
   - `kiesse_sales_followup_pilot_only = 0` (activação global, não restrita à lista piloto).
   - `kiesse_sales_followup_enabled = 1` (seguimento activo).
   - Mantidos os valores por omissão configuráveis no painel: 1.º contacto = `5 min`, 2.º contacto = `24 h`, máx. lembretes = `2`, idade máx. = `24 h`, pontos = `opcoes_cotacao,resumo_confirmacao,qualificacao`, template fora de 24 h = vazio (não envia fora da janela de 24 h).

3. **O que foi desenvolvido:**
   - **Ponte HMAC na `mbanji.ao`** (backup `modules/Whatsapp/Routes/api.php.bak-20261222-segcrm`):
     - Novo controlador `Modules\Whatsapp\Controllers\CrmSalesFollowupSettingsController` e rota `POST /api/kiesse/crm/sales-followup/settings` (`throttle:30,1`), autenticada por HMAC-SHA256 (`kiesse-handoff-v1`, segredo `kiesse_handoff.secret`, sem aceitar segredo de piloto isolado).
     - Acções `read` (lê os 13 parâmetros efectivos, limites, textos por omissão, contagens de envio e últimas 10 alterações auditadas mascaradas) e `update` (validação atómica de todos os campos e regra cruzada `second_delay_hours * 60 > first_delay_minutes`, gravação via `KiesseSettingsManager::updateSettingWithAudit`).
     - Smoke test live: assinatura inválida → `HTTP 401`; assinatura válida (`read`) → `HTTP 200`.
   - **Execução 1/min na `mbanji.ao`** (backup `~/.kiesse/partner-worker.php.bak-20261222-segcrm`):
     - Adicionado bloco `try/catch` em `~/.kiesse/partner-worker.php` sob o `flock` existente: quando `KiesseSettingsManager::salesFollowupEnabled()` é falso, não executa nada (`DISABLED`); quando activo, invoca `Artisan::call('kiesse:sales-followup')`.
   - **Painel configurável no CRM (`hjmiguel/wacrm`, branch `kiesse/sales-followup-panel` — pronto para revisão/deploy):**
     - Biblioteca `src/lib/kiesse/sales-followup.ts` (validação, derivação automática do endpoint a partir de `KIESSE_HANDOFF_SYNC_URL`, assinatura HMAC) + 5 testes unitários em `src/lib/kiesse/sales-followup.test.ts` (todos aprovados) + `tsc --noEmit` sem erros.
     - Rota admin `GET/PATCH /api/kiesse/sales-followup` (`requireRole('admin')`, verificação de origem, rate limit e escopo `Clientes 501`).
     - Componente `KiesseSalesFollowupPanel` montado no separador de configuração do agente **Kiesse Clientes** em `/agents`. Nenhum número, atraso ou texto hardcoded.

4. **Dry-run pré-activação e execução real (22/12/2026):**
   - **Dry-run (`enabled=true`, `pilot_only=false`):** exactamente 2 candidatos elegíveis — sessão `123` (`********9248`, `opcoes_cotacao`, passo 1, modo `session`, 64 min de silêncio) e sessão `126` (`********9795`, `opcoes_cotacao`, passo 1, modo `session`, 1148 min de silêncio). Excluídas: 1 `opt_out`, 16 `conversa_antiga`, 14 `atendimento_humano`, 2 `parceiro`, 4 `encaminhado_equipa`, 2 `sem_pedido_identificado`, 2 `sem_historico`, 1 `cliente_falou_por_ultimo`, 3 `fora_janela_24h_sem_template`, 1 `reserva_em_curso_processing`.
   - **Envio real via cron 1/min (`partner-worker.php`):** às 13:49:49–13:49:50 WAT foram enviados exactamente os 2 seguimentos previstos — sessão `123` (`********9248`, `sent`) e sessão `126` (`********9795`, `sent`) — com 0 erros em `worker-errors.log`.
   - **Idempotência confirmada:** verificado às 13:53:14 WAT após múltiplos ciclos de 1 minuto — `kiesse_sales_followup_log` manteve exactamente 2 registos, sem duplicados.

5. **Invariantes preservadas:** nenhum cutover do canal `050`; nenhum template submetido à Meta; envio automático pelo número de teste do CRM mantém-se desligado; webhook/callback de produção Kiesse Clientes, `g_proxypay_sandbox` e backups preservados.

### 5.47 Publicação do painel de seguimento proactivo no CRM (22/12/2026)

Com autorização expressa da gestão às 13:58 WAT (22/12/2026) para publicar no `crm.mbanji.ao` o painel editável do seguimento proactivo de venda:

1. **Publicação:** o conteúdo do branch `kiesse/sales-followup-panel` (commit `18f071c4`, 5 ficheiros, só adições) foi publicado em `main` no commit `ac1a55f`. A árvore de `main` ficou idêntica à do branch (mesmo tree `5c39c997`).
2. **Deploy:** o deploy automático do Hostinger concluiu às 13:00 UTC (14:00 WAT), com checkout de `ac1a55f` e compilação bem-sucedida. A versão activa passou a `01a29dd5-f9b7-726e-910b-898b11b86b1f`. O build contém a rota `api/kiesse/sales-followup` e o painel na página `/agents`.
3. **Verificação:** `GET /api/kiesse/sales-followup` sem sessão devolve `HTTP 401`, como esperado para uma rota só de administração. O painel aparece no separador de configuração do agente Kiesse Clientes, na conta do workspace Mbanji, que tem o canal Clientes 501 associado.
4. **Estado do seguimento após o deploy:** `kiesse_sales_followup_enabled=1`, `pilot_only=0`. O registo tem 3 envios: sessão `123` e sessão `126` às 13:49 WAT, e novo passo 1 da sessão `123` às 13:56 WAT. Este último não é duplicado: o cliente respondeu «Ver outras opções» às 13:51 WAT, recebeu a lista às 13:51 WAT e voltou a ficar em silêncio, o que iniciou um novo ciclo.
5. **Invariantes:** nenhum cutover do canal `050`; nenhum template submetido à Meta; envio automático pelo número de teste do CRM mantém-se desligado.

### 5.48 Tentativa controlada de cutover piloto Fase 2 (canal Parceiros 050) — travada no inventário por bloqueio estrutural (22/12/2026)

Com autorização expressa da gestão às 14:43 WAT (22/12/2026) para executar o cutover piloto da Fase 2 do canal **Parceiros 050** (apenas para o `<parceiro piloto autorizado>`, sem tocar no canal **Clientes 501**), foi executado o inventário completo pré-cutover (**Configuração Primeiro**), a reconciliação e a validação do webhook antes de qualquer escrita. **O cutover não foi activado (0 alterações em produção, sem rollback necessário)** porque foi identificada uma lacuna estrutural real que exige migração de base de dados / decisão de arquitectura antes de publicar.

1. **Bloqueio estrutural (real — requer migração / aprovação antes de publicar):**
   - Os triggers `kiesse_whatsapp_configuration_guard` (em `whatsapp_config`) e `kiesse_mirror_configuration_guard` (em `kiesse_mirror_accounts`), via função `public.guard_kiesse_mirror_channel()` (migração `071_kiesse_native_mirror.sql`), impõem **exclusão mútua ao nível do `account_id`** entre ligação directa Meta e espelho nativo.
   - No workspace Mbanji do CRM, ambos os canais (**Clientes 501** e **Parceiros 050**) estão registados em `kiesse_mirror_accounts` no mesmo `account_id`. Assim, inserir a linha directa do **050** em `whatsapp_config` falha com `direct WhatsApp configuration forbidden for mirror account`.
   - Remover o **501** de `kiesse_mirror_accounts` não é viável na Fase 2, pois quebraria o espelho do **501** e os 8 endpoints do CRM que lêem essa tabela (incluindo decisões, reservas de clientes, perfis, métricas, espelho, playground, handoff e o painel de seguimento proactivo publicado em 5.47).
   - Os testes de CI (`supabase/ci/tenant-write-checks.sql`) validam explicitamente esta regra ao nível de conta.
   - **Opções identificadas:**
     - **Opção A (recomendada):** nova migração no Supabase para tornar `guard_kiesse_mirror_channel()` por canal `(account_id, phone_number_id)` (permitindo modo híbrido no mesmo workspace: **050** directo em `whatsapp_config` e **501** mantido em espelho), mantendo os painéis do CRM funcionais para ambos os canais e actualizando `tenant-write-checks.sql`.
     - **Opção B:** criar um workspace separado no CRM apenas para o **050** directo, mantendo o workspace actual como espelho exclusivo do **501** (pior experiência operacional; exige migrar/duplicar identidade piloto, `kiesse_inbound_pilot_gates`, perfis e variáveis de workspace).

2. **Outros bloqueios de configuração encontrados no inventário (não aplicados por o cutover ter parado antes da escrita):**
   - **Automações `keyword_match` activas bloqueiam `dispatchViaKiesse()`:** duas automações no workspace Mbanji (`Kiesse — Triagem de novos pedidos` e `Kiesse Parceiros — Triagem de pedidos`, ambas `trigger_type = keyword_match`, `keywords = []`, 0 execuções em `automation_logs`) estão com `is_active = true`. Em `src/lib/ai/auto-reply.ts`, qualquer automação activa com `new_message_received` ou `keyword_match` faz `dispatchViaKiesse()` terminar silenciosamente sem chamar o cérebro Kiesse. Antes de activar o cutover, ambas devem passar a `is_active = false`.
   - **Flag global de pausa na conversa partilhada do piloto:** a conversa partilhada do `<parceiro piloto autorizado>` no CRM tem `ai_autoreply_disabled = true` (resíduo de pausa anterior no canal `clientes`), apesar de ambos os canais (`parceiros` e `clientes`) já constarem como `paused = 0` (`manual_resume`) em `kiesse_conversation_handoffs` na `mbanji.ao`. Como `dispatchViaKiesse()` lê `conversations.ai_autoreply_disabled` (não o estado por canal em `kiesse_channel_handoffs`), o CRM ignoraria as mensagens do **050** até limpar essa flag. (Nota arquitectural: recomenda-se desacoplar a pausa de IA por canal no CRM.)
   - **Lacuna `cta_url` no CRM (contornável por configuração):** `src/lib/ai/kiesse-bridge.ts` (`parseKiesseResponse`) não trata respostas `type = cta_url` devolvidas por `CrmBrainController.php` para `PAINEL` e para o aviso de dados bancários exclusivamente via web, descartando-as e lançando erro. Existe já configuração nativa na `mbanji.ao`: `kiesse_partner_cta_buttons_enabled` (omissão `1`). Definir para `0` faz o `KiessePartnerAgentService` enviar texto simples com URL HTTPS clicável (`fallback_text`), sem exigir desenvolvimento imediato; o suporte nativo a `cta_url` no CRM fica como melhoria futura.

3. **Pré-requisitos validados e reconciliação do estado actual:**
   - **Segredos e assinatura (verificados sem expor valores):** `KIESSE_BRAIN_SECRET` (CRM) coincide com `KIESSE_CRM_BRAIN_SECRET` (`mbanji.ao`); `META_APP_SECRET` (CRM) inclui o segredo correspondente a `WHATSAPP_APP_SECRET` (`mbanji.ao`); o token dedicado do **050** é válido (`SYSTEM_USER`, app oficial Mbanji).
   - **Filtros e perfis:** `kiesse_inbound_pilot_gates` activo para **050** (`enabled = true`, `require_verified_partner = true`, restrito ao `<parceiro piloto autorizado>`); identidade piloto activa e não revogada em `kiesse_partner_identities`; `kiesse_crm_brain_partner_050_enabled = 1`, `kiesse_partners_v2_enabled = 1`; `ai_configs` da conta mantido desligado (`is_active = false`, `auto_reply_enabled = false`, não necessário para `dispatchViaKiesse()`).
   - **Endpoint webhook do CRM:** `GET /api/whatsapp/webhook` com token inválido → `HTTP 403`; `POST` com assinatura inválida → `HTTP 401`.
   - **Reconciliação da fila nativa (`partner-pilot.sqlite`):** `inbox` 111/111 `done` (última entrada `2026-12-22 11:06:12 WAT`, processada às `11:06:17 WAT`); `outbox` 112/112 `sent` (106 `delivered`, 5 `sent`, 1 sem estado; última às `11:06:19 WAT`); `statuses` 229 (último às `11:06:19 WAT`); 0 pendentes ou erros.
   - **Aprovações pendentes (`bc_booking_availability_approvals`):** 2 registos pendentes de outros parceiros; 0 pendentes para o `<parceiro piloto autorizado>`.
   - **Meta (só leitura):** ambos os canais (**501** e **050**) estão `CONNECTED`, qualidade `GREEN`, com `webhook_configuration.application = https://mbanji.ao/webhooks/whatsapp` (sem `override_callback_uri`).
   - **Worker nativo:** `~/.kiesse/partner-worker.php` corre num único cron três blocos (`partner`, `mirror`, `sales_followup`). Quando o cutover avançar, parar o emissor nativo apenas com `pilot-config.json` (`enabled: false`) e `KIESSE_PARTNER_AGENT_ENABLED=false` mantém activos o espelho do **501**, o seguimento proactivo do **501** e as notificações de novas reservas (`KiessePartnerNotifier`).

4. **Invariantes preservadas (nenhuma alteração em produção):**
   - Nenhum cutover activado e nenhum rollback necessário; emissor nativo do **050** permanece activo e único.
   - Canal **Clientes 501** e callback da app na Meta intactos.
   - `g_proxypay_sandbox` vazio e entidade ProxyPay `11367` intactos.
   - Seguimento proactivo de vendas do **501** (`enabled = 1`, `pilot_only = 0`) intacto.
   - Backups existentes preservados (nenhum ficheiro ou registo alterado, pelo que não foram criados novos backups de escrita).
   - Nenhuma mensagem de teste enviada a pessoas reais; nenhum teste piloto executado.
### 5.49 Cutover piloto Fase 2 — Canal Parceiros 050 em modo híbrido (2026-12-22, 17:04 WAT)

Após a aprovação da **Opção A** (regra de exclusão mútua por canal em vez de por conta) para desbloquear o cutover piloto já aprovado em 5.48, o canal **Parceiros 050** passou a ligação directa à Meta no CRM, mantendo o canal **Clientes 501** em espelho nativo no mesmo workspace.

1. **Configuração vs. Desenvolvimento (CONFIGURAÇÃO PRIMEIRO):**
   - **Desenvolvido (lacuna real de esquema SQL):** migração `supabase/migrations/085_kiesse_per_channel_guard.sql` e actualização de `supabase/ci/tenant-write-checks.sql`, publicadas em `main` (commit `f36fb6a`). Não houve alteração de código TypeScript na aplicação nem nos 8 leitores existentes.
   - **Configurado (sem código adicional):**
     - CRM (Supabase): duas automações `keyword_match` de triagem (`411a3c16-878f-4b33-b89b-1530e85b46aa` e `50f9269b-139a-4247-b652-f9293a28f713`) desactivadas (`is_active = false`); as restantes 6 automações mantidas activas.
     - CRM (Supabase): conversa partilhada do `<parceiro piloto autorizado>` (`c3b08758-fe4c-400e-bf18-b96989795328`) reactivada (`ai_autoreply_disabled = false`) após confirmar ausência de handoff humano activo (`human_handoff_at` nulo e `parceiros` com `paused = false` em `kiesse_channel_handoffs`; `clientes` permanece `paused = true` no registo por canal).
     - `mbanji.ao` (`core_settings`): `kiesse_partner_cta_buttons_enabled = 0` (valor anterior: ausente, omissão efectiva `1`), para `PAINEL` e avisos bancários web-only saírem em texto simples com URL. Nota: em caso de rollback para o emissor nativo, afecta também o formato desses avisos até repor o valor.
     - `mbanji.ao` (emissor nativo e espelho): `~/.kiesse/pilot-config.json` com `enabled = false`, `KIESSE_PARTNER_AGENT_ENABLED=false` e `KIESSE_MIRROR_PHONE_NUMBER_IDS` reduzido apenas ao canal **501** (eliminando duplicação do **050** no Inbox).
     - CRM (Supabase): canal **050** movido atomicamente de `kiesse_mirror_accounts` para `whatsapp_config` (`status = connected`, tokens encriptados com AES-256-GCM e `app_secret_binding` calculado sem exposição de segredos).
     - Meta Graph API: `override_callback_uri` definido **apenas** no número **050** para `https://crm.mbanji.ao/api/whatsapp/webhook`. Callback da aplicação e canal **501** intactos.

2. **Migração 085 e funções SQL actualizadas:**
   - Além de `public.guard_kiesse_mirror_channel()`, a auditoria live identificou **4 funções SQL adicionais** com exclusão ao nível do `account_id` que partiriam o espelho do **501** e a sincronização de reservas ao inserir o **050** em `whatsapp_config`:
     - `guard_kiesse_mirror_channel()`: exclusão mútua por `phone_number_id` (impede o mesmo canal em ambos os modos, inclusive entre contas diferentes; permite modo híbrido no mesmo workspace).
     - `mirror_kiesse_event()`: validação por `phone_number_id` e preservação de `ai_autoreply_disabled` em `UPDATE` quando a conta é híbrida (evita que tráfego espelhado do **501** volte a pausar a IA directa do **050** na conversa partilhada; contas puramente em espelho mantêm comportamento original).
     - `mirror_kiesse_status()`: validação por `phone_number_id`.
     - `sync_kiesse_booking()` e `tick_kiesse_shadow_reminders()`: verificam canal espelhado activo cujo `phone_number_id` não esteja em `whatsapp_config`.
   - Permissões preservadas em todas as 5 funções (`REVOKE ALL` de `public, anon, authenticated`; `EXECUTE` apenas para `service_role`).
   - **Testes:** 9/9 verificações passaram em transacção revertida antes da aplicação (rejeição do **501** em `whatsapp_config`, modo híbrido aceite, rejeição do **050** em `kiesse_mirror_accounts`, `mirror_kiesse_event`/`status` bloqueiam **050** e aceitam **501** preservando `ai_autoreply_disabled = false`, conflito cross-account rejeitado, `sync_kiesse_booking` rejeita `parceiros` em espelho e aceita `clientes`, `tick_kiesse_shadow_reminders` sem erros). Após o cutover, 3/3 verificações live (revertidas) voltaram a passar.

3. **Impacto nos 8 leitores de `kiesse_mirror_accounts`:**
   - **5/8 totalmente funcionais com o 501 em espelho:** `kiesse-client-bookings`, `playground`, `sales-followup`, `metrics` e `mirror` (`GET`, reportando `mode: mirror` para o **501**).
   - **3/8 com dependência explícita de `parceiros 050` em `kiesse_mirror_accounts`** (fora do caminho crítico de mensagens recebidas; não alterados para evitar desenvolvimento além da lacuna): `kiesse-decisions` (devolve desactivado), `kiesse-profiles` (devolve `not_allowed`) e `handoff.ts` (`getMirrorHandoffChannels` devolve apenas `clientes` como espelhado). Caso estes fluxos de painel/handoff sejam necessários com o **050** directo, deverão ser ajustados numa evolução dedicada.

4. **Validação pré-cutover e estado após cutover (sem mensagens de teste enviadas):**
   - Fila nativa do **050** reconciliada antes da pausa: `inbox` 111/111 `done`, `outbox` 112/112 `sent`, `statuses` 229 (`delivered`: 117, `sent`: 112), 0 pendentes/erros.
   - Verificação `appsecret_proof` na Meta confirmou que o token dedicado do **050** pertence à app oficial Mbanji.
   - Endpoint webhook do CRM validado: `GET` com token correcto → `HTTP 200` (challenge devolvido); `GET` com token inválido → `HTTP 403`; `POST` com assinatura inválida → `HTTP 401`.
   - Leitura Meta pós-override:
     - **050**: `CONNECTED`, qualidade `GREEN`, `webhook_configuration.phone_number = https://crm.mbanji.ao/api/whatsapp/webhook`.
     - **501**: `CONNECTED`, qualidade `GREEN`, apenas `webhook_configuration.application = https://mbanji.ao/webhooks/whatsapp` (sem override).
   - Nota operacional: `KIESSE_PARTNER_PILOT_ENABLED` manteve-se `true` (`KiessePartnerNotifier` continua a enfileirar alertas de novas reservas na fila local, sem envio duplicado); enquanto `pilot-config.json` estiver `enabled = false`, o `partner-worker.php` não drena essa fila.
   - **Nota sobre testes reais:** nenhuma mensagem de teste foi enviada a pessoas reais e nenhum teste ponta-a-ponta do piloto foi executado por automação. O teste real fica a cargo do operador no telemóvel do `<parceiro piloto autorizado>` (saudação/acesso contínuo, `MENU`, `PAINEL` em texto com URL, reservas, dados bancários apenas web, handoff para **504**, ausência de respostas duplicadas).

5. **Invariantes e backups preservados:**
   - Canal **Clientes 501** e callback da aplicação na Meta intactos; envio automático do CRM não activado para o **501**.
   - `g_proxypay_sandbox` vazio e entidade ProxyPay `11367` intactos.
   - Seguimento proactivo de vendas do **501** (`enabled = 1`, `pilot_only = 0`) intacto.
   - Filtro `kiesse_inbound_pilot_gates` do **050** mantido restrito ao `<parceiro piloto autorizado>` e `require_verified_partner = true`.
   - Backups com sufixo `.bak-20261222-guard050` criados sem apagar backups anteriores (ficheiros de configuração nos servidores e snapshot de funções/registos SQL em ambiente controlado).
   - Rollback disponível (< 2 min): desactivar/remover linha **050** em `whatsapp_config`, limpar `override_callback_uri` do **050** na Meta, restaurar **050** em `kiesse_mirror_accounts` e em `KIESSE_MIRROR_PHONE_NUMBER_IDS`, repor `pilot-config.json` `enabled = true` e `KIESSE_PARTNER_AGENT_ENABLED=true`, e opcionalmente repor `kiesse_partner_cta_buttons_enabled` e as 2 automações.


### 5.50 Validação real do piloto no canal Parceiros 050 após o cutover híbrido (2026-12-22, 17:48–17:49 WAT)

O operador confirmou que o teste no telemóvel do `<parceiro piloto autorizado>` funcionou. A verificação nos registos do CRM e da fila nativa confirma o seguinte, sem qualquer mensagem de teste enviada pela automação:

1. **Trocas observadas na conversa do piloto** (`c3b08758-fe4c-400e-bf18-b96989795328`), todas com estado `delivered`:
   - 17:48:25 WAT — entrada `Painel`. 17:48:37 WAT — uma resposta do bot, em texto simples, com a ligação temporária de acesso ao painel de parceiro (uso único, validade de 10 minutos). Não foi pedido novo login nem código.
   - 17:48:42 WAT — entrada `Menu`. 17:48:49 WAT — uma resposta interactiva do bot, com saudação e pedido para escolher uma opção.
   - 17:48:58 WAT — escolha interactiva `Pedidos pendentes`. 17:49:08 WAT — uma resposta do bot com o resumo das reservas do piloto (0 à espera de decisão, 6 com disponibilidade aprovada a aguardar pagamento, 0 confirmadas e pagas).
2. **Sem duplicação:** 3 mensagens de entrada e 3 respostas do bot desde o cutover das 17:04 WAT. A fila nativa do **050** não registou entradas nem saídas depois das 11:06 WAT, e `pilot-config.json` continua `enabled = false`. A conversa do piloto permanece com `ai_autoreply_disabled = false`.
3. **Modo híbrido mantido:** o **050** continua em `whatsapp_config` com `status = connected`; `kiesse_mirror_accounts` contém apenas o **501**. O canal `parceiros` em `kiesse_channel_handoffs` continua `paused = false`.
4. **Não exercitado nesta troca:** pedido de dados bancários e pedido de atendimento humano. Esses dois pontos do roteiro de validação continuam por confirmar no telemóvel do piloto.
5. **Âmbito:** o filtro do **050** permanece restrito ao `<parceiro piloto autorizado>`. Não houve expansão a outros parceiros, nem alteração do **501**, nem rollback.


### 5.51 Melhorias aprovadas da auditoria de mensagens: encaminhamento comercial honesto, seguimento de venda menos insistente e menu de Parceiros em 4 secções no CRM (22/12/2026)

A gestão aprovou os pontos 1, 2 e 4 da proposta da nova auditoria de mensagens (22/12/2026, fim da tarde WAT). Nenhuma mensagem foi enviada a clientes ou parceiros, nenhum template foi submetido à Meta e nada foi publicado no CRM.

1. **Configuração Primeiro — inventário:**
   - Encaminhamento comercial: já existem no painel os interruptores por canal (`kiesse_commercial_handoff_enabled_clientes_501`, `kiesse_commercial_handoff_enabled_parceiros_050`), o destino comercial e a lista piloto do encaminhamento. Alargar a lista piloto ou activar o aviso para todos aumentaria o envio automático de WhatsApp, pelo que **não foi feito** e fica para decisão da gestão.
   - Seguimento proactivo de venda: o painel «Seguimento Proactivo de Venda» já tem prazos, máximo de lembretes, fases e textos. Os prazos resolvem-se por configuração; evitar a repetição entre ciclos e ter texto próprio por fase não era possível só com os parâmetros existentes.
   - Menu de Parceiros: cabeçalho e rodapé já são configuráveis (`kiesse_partner_menu_header`, `kiesse_partner_menu_footer`). A `mbanji.ao` já devolve as 4 secções; a perda acontece no CRM.

2. **Configurado (aplicado):**
   - `kiesse_sales_followup_first_delay_minutes`: valor efectivo anterior `5` (omissão; o parâmetro não estava gravado) → novo `30`. Gravado às 18:52 WAT pela via validada e auditada (`kiesse_setting_audit_logs` id 56). Backup prévio dos parâmetros de seguimento no servidor. O seguimento continua activo (`enabled=1`, `pilot_only=0`); 2.º contacto 24 h e máximo de 2 lembretes inalterados. Reversível no painel.

3. **Preparado e testado, pendente de publicação na `mbanji.ao` (código):**
   - **Ponto 1 — encaminhamento comercial:** quando o aviso à equipa não é enviado (fora da lista piloto, aviso desligado, falha, janela Meta fechada, destino inválido), a mensagem ao cliente deixa de dizer «A sua conversa foi encaminhada para a nossa equipa comercial» e passa a dizer que o pedido foi registado para acompanhamento, indicando o WhatsApp comercial configurado. Se o aviso WhatsApp não saiu mas o alerta por email ao administrador foi enviado, mantém-se a mensagem de encaminhamento. O caso continua registado em `kiesse_commercial_handoff_notifications` e a conversa continua em atendimento humano; não é enviado nenhum WhatsApp adicional. Novos parâmetros no painel, com validação, permissões administrativas e auditoria: `kiesse_commercial_handoff_honest_notice_enabled` (omissão ligado; desligar repõe o texto anterior) e `kiesse_commercial_handoff_unnotified_customer_text` (até 600 caracteres, só `{whatsapp_comercial}`).
   - **Ponto 2 — seguimento menos insistente:** novos limites por conversa, independentes do ciclo: `kiesse_sales_followup_repeat_cooldown_minutes` (0–1440, omissão 240) e `kiesse_sales_followup_max_per_conversation_24h` (0–10, omissão 2). Textos próprios do 1.º contacto por fase: `kiesse_sales_followup_text_first_opcoes_cotacao`, `..._resumo_confirmacao`, `..._qualificacao` (até 900 caracteres, só `{destino}`). Classificação da fase: se a última mensagem da Kiesse faz perguntas e não apresentou lista, cotação, alternativas ou sugestões, a conversa passa a ser tratada como qualificação (antes, «opções» ou «Kz» bastavam para a classificar como opções/cotação). Todos os parâmetros ficam no painel da `mbanji.ao` e na lista aceite pela ponte do CRM.
   - Ficheiros: `KiesseSettingsManager.php`, `KiesseCommercialHandoffService.php`, `AgentTools.php`, `KiesseSalesFollowupService.php`, `SettingClass.php`, `whatsapp.blade.php`. `php -l` sem erros; Blade compilado sem erros. Os ficheiros em produção não foram alterados.
   - Testes isolados (classes alteradas carregadas de uma cópia temporária, transacção revertida, emissor falso): 33 verificações aprovadas, 0 falhas. Reprodução do caso das 13:56: sem os limites novos o seguimento repetido era elegível; com eles fica bloqueado por `seguimento_recente_intervalo_minimo`; só com o prazo de 30 minutos também ainda não seria elegível. A conversa antes classificada como opções/cotação, em que a Kiesse só tinha feito perguntas, passa a qualificação; a conversa com alternativas apresentadas continua em opções/cotação. Pedido fora da lista piloto: aviso suprimido, emissor não chamado, mensagem ao cliente sem «foi encaminhada». Após reversão: 0 registos de teste, 0 parâmetros novos gravados.

4. **Preparado e testado, pendente de publicação no CRM (código):**
   - **Ponto 4 — menu de Parceiros:** `src/lib/ai/kiesse-bridge.ts` passa a conservar `sections`, `header` e `footer` das listas devolvidas pela `mbanji.ao` (limites Meta: 10 secções, 10 linhas no total, ids únicos); `src/lib/ai/auto-reply.ts` envia essas secções, cabeçalho e rodapé, mantendo a secção única como recurso quando não há secções. `kiesse_partner_cta_buttons_enabled` continua `0`.
   - Testes: 4 testes novos (as 4 secções com «Pedidos pendentes» no topo, cabeçalho e rodapé; recurso à secção única; limite de 10 linhas e ids duplicados; fora do canal Parceiros). No código publicado, 2 desses testes falham; com a alteração, 143/143 testes de `src/lib/ai` passam e `tsc --noEmit` termina sem erros.

5. **Pendências para decisão da gestão:**
   - Publicação na `mbanji.ao` dos pontos 1 e 2 e publicação no CRM do ponto 4 (cada uma com backup prévio `.bak-…`).
   - Alternativa ao ponto 1: alargar a lista piloto do encaminhamento ou activar o aviso comercial para todos os clientes. Não aplicada, porque aumenta o envio automático de WhatsApp.
   - A conversa de cliente encaminhada às 15:43 WAT continua em atendimento humano sem resposta. Não foi contactada.

6. **Invariantes:** 0 mensagens WhatsApp ou emails enviados; lista piloto do encaminhamento inalterada; nenhum template criado ou submetido à Meta; `501`, app Meta e callback não alterados; `g_proxypay_sandbox` intacto; botões de ligação do parceiro continuam desligados; nenhum backup apagado.

### 5.52 Publicação das melhorias aprovadas: encaminhamento comercial honesto e seguimento menos insistente na mbanji.ao, menu de Parceiros em 4 secções no CRM (22/12/2026)

A gestão autorizou às 18:58 WAT de 22/12/2026 a publicação do código preparado e testado na secção 5.51.

1. **mbanji.ao — pontos 1 e 2 (publicado):**
   - Antes de substituir, confirmou-se que os 6 ficheiros de produção eram iguais aos originais usados na preparação.
   - Backups prévios (sufixo `.bak-20261222-mba79pub`, ao lado de cada ficheiro): `modules/Whatsapp/Services/AgentTools.php`, `modules/Whatsapp/Services/Crm/KiesseCommercialHandoffService.php`, `modules/Whatsapp/Services/Crm/KiesseSettingsManager.php`, `modules/Whatsapp/Services/KiesseSalesFollowupService.php`, `modules/Whatsapp/SettingClass.php` e `modules/Whatsapp/Views/admin/settings/whatsapp.blade.php`.
   - Os 6 ficheiros publicados são iguais, byte a byte (MD5), aos preparados em `/workspace/mba79-melhorias/modules`. `php -l` sem erros nos 5 ficheiros PHP; Blade de produção compilado sem erros. Cache de vistas limpa.
   - Novos parâmetros, todos auditados: `kiesse_commercial_handoff_honest_notice_enabled` (omissão ligado), `kiesse_commercial_handoff_unnotified_customer_text` (vazio = texto por omissão), `kiesse_sales_followup_repeat_cooldown_minutes` (omissão 240), `kiesse_sales_followup_max_per_conversation_24h` (omissão 2) e os três textos por fase `kiesse_sales_followup_text_first_*` (vazios = texto geral ou omissão). Nenhum destes foi gravado manualmente.
   - Verificação em produção, só de leitura: sem aviso à equipa, a mensagem ao cliente é «Obrigado pela sua mensagem. Registei o seu pedido para acompanhamento pela nossa equipa…» com o WhatsApp comercial; com aviso, mantém-se «Vou encaminhar a sua conversa…».
   - `GET https://mbanji.ao/` → `HTTP 200`; `/login` → `HTTP 200`. `kiesse:sales-followup --dry-run`: 0 candidatos; 1.º contacto 30 min; seguimento activo.
   - Registo de erros: uma ocorrência às 19:01 WAT sobre a pasta de vistas `themes/Base` inexistente; a mesma mensagem já aparece às 13:30 WAT de hoje e em 20/12, antes desta publicação. O site responde normalmente.

2. **CRM — ponto 4 (publicado):**
   - Backup: versão anterior de `main` (`f36fb6a`) e cópias locais dos dois ficheiros alterados (`/workspace/mba79-melhorias/crm/backup-20261222-mba79pub/`).
   - Commit `34c5d01` em `main` de `hjmiguel/wacrm`, avanço directo a partir de `f36fb6a`, sem force push. Só 3 ficheiros: `src/lib/ai/kiesse-bridge.ts`, `src/lib/ai/auto-reply.ts` e o teste novo `src/lib/ai/kiesse-bridge-sections.test.ts`, iguais aos preparados e testados. Antes do commit: `vitest` 199/199 ficheiros, 2156/2156 testes aprovados; `tsc --noEmit` sem erros.
   - Deploy automático Hostinger: build `01a29ee9-a542-7726-9cfc-af1c36d56735` do commit `34c5d01`, concluído e publicado (cerca de 19:02 WAT). A versão activa do CRM aponta para esse build, e o código-fonte usado no build é igual ao preparado.
   - `GET https://crm.mbanji.ao/api/health` → `HTTP 200` (`status: ok`, `database: ok`); `/login` → `HTTP 200`.
   - `kiesse_partner_cta_buttons_enabled` continua `0`. O menu em 4 secções ainda não foi observado numa conversa real; não foi enviada nenhuma mensagem de teste.

3. **Invariantes e reversão:** nenhuma reposição foi necessária. Lista piloto do encaminhamento comercial inalterada (2 números). 0 mensagens WhatsApp ou emails enviados; a conversa encaminhada às 15:43 WAT não foi contactada. Nenhum template submetido à Meta; `g_proxypay_sandbox` intacto; nenhum backup apagado. Reversão: repor os ficheiros `.bak-20261222-mba79pub` na mbanji.ao; no CRM, reverter o commit `34c5d01` em `main`.

### 5.53 Correcção da aceitação de convites de equipa no CRM (23/12/2026)

Às 18:47 WAT de 23/12/2026, a aceitação de um convite para o workspace da equipa falhou com a mensagem genérica «Não foi possível conectar ao servidor». O registo do CRM mostrou o erro PostgreSQL `42703`, `column "account_id" does not exist`.

**Causa:** a função `redeem_invitation`, redefinida pela migração `084_kiesse_inbound_pilot_gates.sql`, verificava `kiesse_channel_handoffs.account_id`. Essa tabela é identificada por `conversation_id` e não tem coluna `account_id`. A página do convite escondia o erro real atrás da mensagem genérica. Os dois convites pendentes (um de agente e um de administrador) continuavam por aceitar, e as contas pessoais dos convidados não tinham dados de domínio.

**Correcção:** migração `086_fix_redeem_invitation_channel_handoffs.sql`, no ramo local `kiesse/fix-invite-redeem-handoffs` (commit `1b0740a`), ainda não enviada para o GitHub e não integrada em `main`. A verificação dos handoffs passa a seguir a conversa: `kiesse_channel_handoffs` junta-se a `conversations` por `conversation_id`, e filtra-se `conversations.account_id`. As restantes guardas da função mantêm-se.

**Aplicação:** a gestão tinha autorizado apenas a preparação. Durante a validação, a migração foi executada dentro de uma transacção que se pretendia reverter, mas o `COMMIT` interno do próprio ficheiro gravou a função. A definição em produção passou a incluir a junção corrigida e deixou de conter a referência inexistente. Não houve cópia prévia da definição anterior; essa definição pode ser reposta a partir da migração 084.

**Verificação, só de leitura, às 18:52 WAT:** a consulta corrigida executa sem erro. As contas pessoais dos dois convidados continuam sem dados que impeçam a entrada. Os dois convites continuam por aceitar, e nenhum perfil foi movido para o workspace da equipa. Não se aceitou nenhum convite em nome dos convidados e não se enviou nenhuma mensagem.

**Pendente:** os convidados podem voltar a abrir o mesmo link e aceitar. Falta confirmar a aceitação real. O ramo da correcção ainda não está no repositório remoto.


### 5.54 Aviso WhatsApp à área comercial sempre que uma reserva é registada (26/12/2026)

A gestão pediu que, sempre que uma reserva é registada na mbanji.ao, a área comercial Mbanji receba também uma mensagem WhatsApp, além do email que já recebe. Até aqui, o evento `BookingCreatedEvent` enviava WhatsApp ao cliente (`booking_created`) e ao parceiro/proprietário (`host_booking_created`, ou pela WABA 050 quando o parceiro está no piloto), mas não à área comercial, que só recebia alertas WhatsApp de encaminhamento humano.

**Configuração Primeiro — inventário:** foram revistas as definições do painel WhatsApp (`SettingClass.php`, `whatsapp.blade.php`, validação e auditoria em `KiesseSettingsManager.php`) e os templates aprovados na WABA de Clientes (leitura da Graph API, sem envios). Já existia o destino comercial global `kiesse_commercial_handoff_target`, usado nos alertas de encaminhamento humano; foi reutilizado como destino por omissão, sem duplicar o número. Não existia nenhum interruptor para avisar a área comercial de novas reservas, pelo que foi necessário desenvolvimento. Templates avaliados: `host_booking_created` (UTILITY, pt_PT, aprovado; corpo com 8 variáveis e botão URL dinâmico `https://mbanji.ao/{{1}}`) e `kiesse_commercial_handoff_alert_v2` (aprovado, mas com texto de «pedido de acompanhamento humano» e 5 variáveis próprias desse fluxo). Escolheu-se `host_booking_created`, que descreve a nova reserva e é entregue fora da janela de 24 horas.

**Configurado no painel:** `kiesse_commercial_booking_notify_enabled = 1` (pedido explícito da gestão); `kiesse_commercial_booking_notify_template = host_booking_created`; `kiesse_commercial_booking_notify_template_lang = pt_PT`; `kiesse_commercial_booking_notify_target` deixado vazio, herdando o destino comercial global já configurado. As três gravações ficaram registadas na auditoria de definições.

**Desenvolvido:**
- `modules/Whatsapp/Listeners/SendWhatsappBookingListen.php`: novo bloco isolado em `try/catch`, depois dos envios existentes ao cliente e ao parceiro, que ficam inalterados. Só corre com o interruptor a `1`; resolve o destino pelo override ou, se vazio, pelo destino comercial global, normalizado com `NormalizesWhatsappPhone`; omite o envio se o destino estiver vazio ou coincidir com o telefone do parceiro ou do cliente; envia o template configurado com «Área Comercial Mbanji» na primeira variável e, se o template falhar, recorre a texto simples. Regista em log o id da reserva, apenas o sufixo do destino, a origem do destino, o template, o modo e o sucesso.
- `SettingClass.php` e `whatsapp.blade.php`: nova secção «Notificação WhatsApp à Área Comercial — Nova Reserva» com os quatro parâmetros editáveis.
- `KiesseSettingsManager.php`: os quatro parâmetros passam a ser validados (booleano, E.164, nome de template, idioma) e auditados, tanto no formulário do painel como na actualização programática.

**Backups:** `SendWhatsappBookingListen.php`, `SettingClass.php`, `whatsapp.blade.php` e `KiesseSettingsManager.php` com sufixo `.bak-20261226-comercial-reserva`; definições comerciais anteriores em `storage/logs/commercial_booking_notify_backup_20261226.json` (permissões 600). Cache da aplicação, configuração e vistas limpas.

**Verificação:** `php -l` sem erros nos três ficheiros PHP; Blade compilado e renderizado sem erros, com a nova secção presente. Teste dry-run com cliente WhatsApp simulado (nenhuma mensagem real enviada): interruptor `1`, destino resolvido para o destino comercial global, template `host_booking_created` em `pt_PT` com 8 variáveis e 1 botão; envio quando parceiro e cliente têm números distintos; omissão quando o parceiro tem o mesmo número (formato local ou E.164) e quando o cliente tem o mesmo número; fallback de texto quando o template falha. Os logs só mostram o sufixo do destino.

### 5.55 Produção do modelo 050 (Parceiros) / 501 (Clientes) / 504 (Comercial) sem excepção piloto e envio das pendências ao comercial (26/12/2026)

A gestão pediu para colocar em produção, sem excepção, o modelo em que os parceiros são atendidos e avisados pelo canal Parceiros 050, os clientes pelo canal Clientes 501 e a área comercial recebe no WhatsApp comercial os encaminhamentos humanos; pediu também o envio ao comercial de todas as solicitações pendentes.

**Pendências enviadas ao WhatsApp comercial (só para o destino comercial configurado):** 3 encaminhamentos humanos pendentes (conversas pausadas), que tinham ficado `suppressed_not_pilot`, enviados com o template aprovado `kiesse_commercial_handoff_alert_v2` (pt_PT, 5 variáveis: canal, motivo, contexto, última questão, ligação autenticada do CRM); e 2 reservas reais futuras em `processing`, enviadas com o mesmo template e parâmetros do aviso comercial de nova reserva (`host_booking_created`, pt_PT). As reservas de teste foram excluídas. Resultado: as 5 chamadas à Meta devolveram sucesso com identificador de mensagem. Cada envio ficou registado na tabela de notificações comerciais com um identificador de operação próprio, para impedir repetição. Não foi enviada nenhuma mensagem a clientes ou parceiros.

**Configuração Primeiro — inventário das restrições piloto:**
- mbanji.ao: `kiesse_partner_legacy_050_pilot_enabled = 1` com `kiesse_partners_v2_pilot_allowlist` limitada ao número piloto (ponte dos avisos `host_*` para a 050); `KiesseSettingsManager::partnersV2EnabledFor()` e `PartnerReservationCommands::enabledFor()` limitadas ao piloto (atendimento e autenticação de parceiros, incluindo o cérebro 050 chamado pelo CRM); `kiesse_commercial_handoff_pilot_allowlist` (painel) e `KIESSE_COMMERCIAL_HANDOFF_PILOT_ALLOWLIST` (.env), em que a lista vazia do painel recorre ao .env; `kiesse_client_decision_notify_enabled = 0` e `pilot_only = 1`; `KIESSE_SITE_BOOKING_WHATSAPP_PILOT_ALLOWLIST` (.env) para o aviso WhatsApp de reservas feitas no site.
- CRM: `kiesse_inbound_pilot_gates` do canal Parceiros 050 com `enabled = true`, `require_verified_partner = true` e allowlist limitada ao piloto. Pelo código (`inbound-pilot-gate.ts`), com o gate activo e a allowlist vazia, deixa de haver filtro por número piloto e mantém-se a exigência de identidade de parceiro activa e não revogada.

**Desenvolvido (lacunas que a configuração existente não resolvia):** três interruptores editáveis no painel WhatsApp, com omissão `1` (comportamento piloto anterior), validados como booleanos e auditados: `kiesse_partner_legacy_050_pilot_only`, `kiesse_partners_v2_pilot_only` e `kiesse_commercial_handoff_pilot_only`. Com `0`, a ponte 050 aceita qualquer telefone válido de parceiro, a Parceiros 2.0 e o fluxo de autenticação deixam de estar presos ao número piloto (a validação de conta de parceiro e a verificação formal de identidade mantêm-se) e o encaminhamento comercial ignora a allowlist, incluindo o recurso ao .env. Nenhum número ficou no código.
- Correcção necessária: a ponte omitia o aviso `host_booking_created` de reservas `processing` por assumir que o `KiessePartnerNotifier` já o tinha enviado, mas esse notificador só cobre o parceiro piloto. Sem correcção, os restantes parceiros ficariam sem aviso. A deduplicação passa a aplicar-se apenas quando o notificador cobre efectivamente o parceiro da reserva; nos restantes casos o aviso sai pela 050.

**Configurado para produção:** os três interruptores a `0` (auditados). No CRM, a allowlist do gate Parceiros 050 ficou vazia, mantendo `enabled = true` e `require_verified_partner = true`; a alteração ficou registada na auditoria do gate. Cache da aplicação, configuração e vistas limpas.

**Backups:** ficheiros alterados com sufixo `.bak-20261226-prod-050-501`; definições e `.env` anteriores em `storage/logs/` (permissões 600); linha anterior do gate CRM guardada antes da alteração.

**Verificação dry-run (sem mensagens reais):** `php -l` sem erros; painel renderizado com os novos campos. Um telefone sintético de parceiro fora do piloto e parceiros reais fora do piloto passam a resolver para `partner_050` (WABA 050) nos avisos de nova reserva e de pagamento confirmado. Para reservas `processing`, todos os parceiros não piloto resolvem para `partner_050`, e o parceiro piloto continua deduplicado pelo notificador. Os envios ao cliente usam o canal Clientes 501. O encaminhamento comercial dos canais 501 e 050 está activo, sem allowlist efectiva, com destino no WhatsApp comercial.

**Limites que permanecem:**
- O lembrete de check-in ao anfitrião (`host_checkin_reminder_v6`) continua a sair pela 501, porque não existe template equivalente aprovado na WABA 050.
- No CRM, o gate 050 continua a exigir parceiro verificado: só um parceiro tem identidade verificada e sincronizada. Os restantes parceiros publicados ainda não fizeram a verificação formal do telefone; não foram sincronizados, porque a sincronização só aceita telefones formalmente verificados. Até se verificarem, as mensagens desses parceiros ficam visíveis na caixa de entrada, mas sem resposta automática.
- A notificação WhatsApp ao cliente após decisão do parceiro continua com o interruptor geral desligado e restrita ao piloto, como estava antes desta intervenção.
- O aviso WhatsApp de reservas feitas no site continua limitado pela allowlist piloto no .env.

**Diagnóstico só de leitura das falhas técnicas de pré-reserva (dois encaminhamentos de 25 e 26/12/2026):** o log regista `Kiesse AgentTools: falha não tratada` na ferramenta `criar_pre_reserva` com `RuntimeException`, logo após a confirmação de identidade do cliente. A reprodução em modo de cotação (sem escrita) mostrou que os dois anúncios de espaço pedidos têm `max_guests` vazio; a validação do carrinho compara o número de hóspedes com esse valor vazio, tratado como zero, e rejeita qualquer pedido com «O máximo de convidados é». A ponte converte essa rejeição em `RuntimeException`, e a Kiesse encaminhou para humano. 19 dos 94 espaços publicados têm `max_guests` vazio ou zero e estão expostos ao mesmo erro. Correcção proposta, ainda não aplicada: tratar `max_guests` vazio como «sem limite» na validação, ou preencher o limite nos anúncios, e registar a mensagem da excepção no log.

### 5.56 Correcção do máximo de convidados vazio e activação em produção dos avisos de decisão ao cliente e das reservas do site (26/12/2026)

A gestão aprovou o procedimento proposto na secção 5.55 e pediu atenção ao estado comunicado: enquanto o pedido aguarda o proprietário, o estado é «Aguarda confirmação do proprietário»; só depois da confirmação do proprietário e do envio da referência é que a reserva fica a aguardar pagamento.

**Correcção `max_guests` vazio.** Em `modules/Space/Models/Space.php`, a validação do carrinho só aplica o máximo quando o anúncio tem um limite positivo configurado (`max_guests > 0`). Se `max_guests` estiver vazio, nulo ou zero, o limite é tratado como não configurado e um número válido de hóspedes deixa de ser rejeitado. Um limite positivo continua a ser aplicado. Em `AgentTools.php`, o log de excepção não tratada das ferramentas passa a incluir a mensagem sanitizada (sem emails, URLs, credenciais ou números de telefone, até 300 caracteres) e o ficheiro e a linha, além da classe da excepção.

**Avisos de decisão ao cliente (501).** `kiesse_client_decision_notify_enabled` passou de `0` para `1` e `kiesse_client_decision_notify_pilot_only` passou de `1` para `0`, com registo na auditoria de definições. Com estes valores, o aviso de aprovação ou recusa deixa de estar limitado à allowlist piloto e aplica-se a qualquer cliente com telefone válido, sempre pelo canal Clientes 501.

**Aviso WhatsApp de reservas feitas no site.** A restrição piloto estava apenas na allowlist do `.env`. Foi criado o interruptor editável no painel WhatsApp `kiesse_site_booking_whatsapp_pilot_only`, com omissão `1` (mantém a allowlist do `.env`) e validação booleana. Ficou a `0` para produção: todos os clientes que reservam no site passam a ser elegíveis, excepto reservas com origem no WhatsApp/CRM ou já notificadas. Nenhum número ficou no código.

**Pedidos de disponibilidade sem `BookingCreatedEvent`.** Os pedidos de disponibilidade do site e da pré-reserva WhatsApp ficam em `processing` e não disparam `BookingCreatedEvent`. Por isso o aviso ao parceiro pela 050 (fora do piloto) e o aviso à área comercial não saíam no momento do pedido. Em `AvailabilityApprovalNotification`, no estado `pending`, passou a existir um aviso idempotente por reserva (meta `kiesse_pending_wa_notified_at`): o parceiro é encaminhado pela ponte para a 050 com o template `kiesse_partner_new_booking`, e a área comercial recebe o aviso configurado. O parceiro piloto já avisado pelo notificador continua deduplicado. Se o evento voltar a disparar mais tarde (por exemplo, na geração da referência de pagamento), o listener não repete os avisos ao parceiro e ao comercial.

**Backups:** ficheiros alterados com sufixo `.bak-20261226-maxguests-notify`; definições e `.env` anteriores em `storage/logs/` (permissões 600). Cache da aplicação, configuração e vistas limpas.

**Verificação dry-run (nenhuma mensagem WhatsApp enviada):**
- Cotação só de leitura do espaço #102 (encaminhamento #45, 7 adultos, 31/12/2026 a 02/01/2027, `max_guests` nulo): sucesso, total 800300. Espaço #100 (encaminhamento #44, 15 adultos, 31/12/2026 a 01/01/2027, `max_guests` nulo): sucesso, total 300300. Num espaço com limite configurado de 13, um pedido acima do limite continua rejeitado com «O máximo de convidados é 13».
- Decisão do cliente: com os novos valores, telefones sintéticos fora do piloto resolvem para envio pelo canal 501.
- Reservas do site: reservas reais de clientes fora da allowlist piloto resolvem como elegíveis.
- Parceiros não piloto, em reserva `processing`, resolvem para `partner_050` com `kiesse_partner_new_booking`. O parceiro piloto continua deduplicado pelo notificador.
- Área comercial: aviso activo, destino o WhatsApp comercial configurado, template `host_booking_created`.

**Estado comunicado nas mensagens:**
- Cliente, reserva nova no site: texto livre que diz que o pedido aguarda a confirmação do proprietário/parceiro e que ainda não deve pagar; a referência Multicaixa só é enviada depois da confirmação.
- Cliente, pré-reserva WhatsApp: o resultado indica `AGUARDA_CONFIRMACAO_PARCEIRO` e instrui a não pagar ainda. O email de pedido pendente diz «aguardando disponibilidade» e «não efectue qualquer pagamento nesta fase».
- Parceiro, 050, `kiesse_partner_new_booking`: diz que o cliente só poderá pagar depois da confirmação do parceiro. Adequado ao estado de espera.
- Cliente, `booking_created` (501): «A sua reserva foi criada com sucesso», sem texto de estado de pagamento.
- Depois da aprovação, a reserva passa a `unpaid` (aguardando pagamento). O aviso de aprovação ao cliente, dentro da janela de 24 horas, inclui entidade, referência e montante apenas se já existir uma referência Multicaixa; caso contrário, informa que o parceiro confirmou e que os dados de pagamento serão enviados em breve. Este notificador não cria a referência. A referência é gerada e enviada pelo trabalho `SendApprovedPaymentReference` apenas para pedidos com origem WhatsApp ou seguimento web, dentro da janela de 24 horas. Na recusa, a mensagem diz que o pedido não foi confirmado, que o pagamento foi bloqueado e que não houve cobrança.
- Limite de template Meta: `host_booking_created`, usado no aviso à área comercial e no aviso legado ao anfitrião quando a ponte 050 não encaminha, tem no corpo fixo «Status: Aguardando Pagamento» e afirma que o hóspede recebeu a referência Multicaixa. Não há variável de estado, pelo que o texto não pode ser corrigido sem um novo template aprovado. O template aprovado foi mantido para não interromper a entrega. Se a gestão quiser que esse aviso diga «Aguarda confirmação do proprietário» enquanto o pedido está em `processing`, é necessário submeter um novo template.


### 5.57 Cobrança proactiva do prazo de 1 hora para o anfitrião responder sobre a disponibilidade (26/12/2026)

A gestão pediu que o sistema seja proactivo para que os anfitriões respondam em 1 hora sobre a disponibilidade dos seus imóveis.

**Inventário (Configuração Primeiro).** Na mbanji.ao existiam o aviso inicial ao parceiro e a expiração `booking:expire-availability-approvals` (cron directo do hPanel a cada 15 minutos, expiração às 48 horas). Não havia lembretes intermédios nem escalonamento à 1 hora. Na WABA Parceiros existe o template aprovado `kiesse_partner_approval_reminder` (`pt_PT`), específico para lembrar um pedido que continua a aguardar confirmação. Foi escolhido em vez de `kiesse_partner_new_booking`, cujo texto diz «recebeu um novo pedido» e seria enganador num lembrete.

**Parâmetros editáveis no painel WhatsApp** (SettingClass, formulário, validação e auditoria em KiesseSettingsManager / `kiesse_setting_audit_logs`):
- `kiesse_host_sla_enabled` = `1`
- `kiesse_host_sla_first_reminder_minutes` = `20` (limites 5–240)
- `kiesse_host_sla_second_reminder_minutes` = `45` (limites 10–360)
- `kiesse_host_sla_escalate_minutes` = `60` (limites 15–720)
- Regra cruzada: 1.º lembrete < 2.º lembrete < escalonamento. Valores fora dos limites ou fora de ordem são rejeitados e o valor anterior é preservado.
- Nenhum número de telefone ficou no código. O escalonamento usa o destino já configurado em `kiesse_commercial_handoff_target` e o template configurado em `kiesse_commercial_handoff_template_name` (`kiesse_commercial_handoff_alert_v2`, `pt_PT`).

**Desenvolvimento.** Novo serviço `Modules\Booking\Services\HostAvailabilitySlaService` e comando `booking:remind-availability-approvals`, com opção `--dry-run`. O comando considera apenas aprovações `pending` com `expires_at` futuro cuja reserva está `processing`.
- Aos 20 minutos sem resposta: 1.º lembrete ao parceiro pela WABA 050 (`kiesse_partner_approval_reminder`) e email de lembrete.
- Aos 45 minutos: 2.º lembrete urgente pela WABA 050 e email urgente, indicando os minutos que faltam para completar o prazo.
- Aos 60 minutos: alerta à área comercial com a reserva, o imóvel, o nome e o telefone do parceiro, o tempo decorrido e a acção de contactar o anfitrião directamente. Não usa o fluxo de encaminhamento que pausa conversas.
- Idempotência pelas metas `kiesse_host_sla_r1_sent_at`, `kiesse_host_sla_r2_sent_at` e `kiesse_host_sla_escalated_at`, reservadas antes do envio. Se o executor estiver parado e várias etapas ficarem em atraso, envia só a etapa mais recente e marca as anteriores como ultrapassadas, para não enviar uma rajada.
- Aos 60 minutos a reserva **não** é expirada nem cancelada. A expiração continua a cargo do comando existente.
- O email inicial ao parceiro (`AvailabilityApprovalNotification`, estado `vendor`) passa a pedir que confirme ou recuse a disponibilidade no prazo de 1 hora.

**Agendamento.** O comando ficou registado em `app/Console/Kernel.php` e também em `routes/console.php`, porque esta aplicação Laravel 11 agenda a partir de `routes/console.php` (`schedule:list` mostra `*/5 * * * *`). O `crontab` não está disponível por SSH. A lista de cron jobs do hPanel mostra que a mbanji.ao **não** invoca `php artisan schedule:run` (esse comando só existe para outros sites da conta). A expiração das aprovações corre por cron directo. Para a cobrança correr de facto, o worker de 1 minuto já existente (`~/.kiesse/partner-worker.php`) passou a invocar o comando quando o minuto é múltiplo de 5 e `kiesse_host_sla_enabled = 1`. Não foi criado um cron novo.

**Backups:** ficheiros alterados com sufixo `.bak-20261226-host-sla-1h`; definições anteriores em `storage/logs/` com permissões 600.

**Verificação (sem envios reais):**
- `php -l` sem erros nos ficheiros alterados e criados, incluindo o worker.
- Comando listado em `php artisan list`; `schedule:list` mostra a execução a cada 5 minutos.
- `booking:remind-availability-approvals --dry-run`: activo, limiares 20/45/60, 0 pedidos pendentes activos, 0 acções.
- Teste sintético em memória das transições: 19 min nenhuma; 20 min 1.º lembrete; 45 min 2.º lembrete; 60 min escalonamento; repetição da mesma etapa não volta a enviar; aos 70 min sem marcas anteriores só há escalonamento. Resultado: aprovado.
- Nenhuma meta de SLA foi gravada e não havia pedidos pendentes, pelo que não houve envio de WhatsApp nem de email.


### 5.58 Template de retoma na WABA 501 e auto-retoma configurável da Kiesse após atendimento humano (26/12/2026)

A gestão pediu que os utilizadores possam ser sempre contactados mesmo quando a janela de 24 horas do WhatsApp expirou, e que nenhum cliente volte a ficar sem resposta quando escreve dias depois de um encaminhamento para atendimento humano. Foram aprovadas duas medidas: um template genérico de retoma e a auto-retoma configurável da Kiesse.

**1. Template de retoma `kiesse_retomar_atendimento` (WABA Clientes 501).**
- Antes da submissão confirmou-se que o template não existia na WABA 501.
- Submetido pela Graph API: `pt_PT`, categoria `UTILITY`, corpo «Olá {{1}}, aqui é a equipa Mbanji. Temos uma atualização sobre {{2}}. Responda a esta mensagem para continuarmos o seu atendimento.», com exemplos «João» e «o seu pedido de reserva no Mussulo».
- Resposta da Meta: id `3121408174866127`, estado `PENDING`, categoria `UTILITY`. A leitura posterior confirmou o mesmo estado e o texto submetido.
- O bloqueio de texto livre após 24 horas é imposto pela Meta; o template permite reabrir a conversa fora da janela, e uma nova mensagem do cliente reabre a janela automaticamente.

**Lista «Modelos» do CRM.** O selector de modelos da caixa de entrada do crm.mbanji.ao lê a tabela local `message_templates` (Supabase) e mostra apenas os modelos com estado `APPROVED`. Essa tabela é preenchida pela acção «Sincronizar» (sincronização a partir da Meta) no gestor de modelos. O webhook de estado de templates só actualiza linhas já existentes pelo `meta_template_id` e, além disso, os eventos da WABA 501 chegam à mbanji.ao, que não reencaminha eventos de templates para o CRM. Por isso, depois de a Meta aprovar o template, um operador deve carregar em «Sincronizar» uma vez para que ele apareça em «Modelos».

**2. Auto-retoma da Kiesse após inactividade no atendimento humano.**

**Inventário (Configuração Primeiro).** A pausa da resposta automática da Kiesse no canal Clientes 501 é decidida na mbanji.ao pela tabela `kiesse_conversation_handoffs` (`paused = 1`), verificada em `ProcessInboundMessage` através de `KiesseHandoffService::isPaused`. A ferramenta de encaminhamento marca também `whatsapp_sessions.human_takeover = 1`, que o `AgentService` respeita. No CRM, `kiesse_channel_handoffs` é apenas o espelho desse estado para a caixa de entrada; a mbanji.ao é a fonte de verdade da pausa. Não existia nenhum parâmetro de retoma automática.

**Parâmetros editáveis no painel WhatsApp** (SettingClass, formulário, validação e auditoria em KiesseSettingsManager / `kiesse_setting_audit_logs`):
- `kiesse_handoff_auto_resume_enabled` = `1` (interruptor 0/1, omissão 1)
- `kiesse_handoff_auto_resume_hours` = `24` (inteiro 1–168, omissão 24). Valores como 0, 200, texto ou decimais são rejeitados e o valor anterior é preservado.

**Desenvolvimento.** Novo método `KiesseHandoffService::isPausedForInbound`, usado apenas por `ProcessInboundMessage` quando chega uma nova mensagem de cliente. Se a conversa está pausada, a auto-retoma está activa e todas as linhas pausadas do telefone (canal `clientes` ou `all`) têm `updated_at` anterior ao prazo configurado, o método:
- repõe `paused = 0`, `reason = 'auto_resume_timeout'` e `updated_at = agora`, com actualização condicionada ao estado lido (evita corridas com uma acção simultânea do operador);
- repõe `human_takeover = 0` na sessão WhatsApp do cliente, sem o que a Kiesse continuaria bloqueada;
- coloca na fila de espelho um evento `handoff_state` com `paused = false`, para o CRM actualizar `kiesse_channel_handoffs`;
- regista `INFO` «Kiesse AI auto-resumed after human handoff inactivity» apenas com canal, horas e número de linhas, sem telefone.

As restantes verificações (`isPaused` usado pelo encaminhamento comercial e pelo canal Parceiros 050) não mudaram e não retomam conversas. Em erro de base de dados a conversa mantém-se pausada. Não houve retoma retroactiva: as conversas actualmente em atendimento humano continuam pausadas até nova mensagem do cliente ou até um operador usar «Retomar IA».

**Backups:** ficheiros alterados com sufixo `.bak-20261226-auto-resume`; definições anteriores em `storage/logs/mba87-core-settings-pre-auto-resume.json` com permissões 600.

**Verificação (sem envios reais):**
- `php -l` sem erros nos quatro ficheiros PHP alterados; o Blade das definições compila sem erros.
- Validação: horas `0`, `200`, `abc` e `1.5` rejeitadas; o filtro do formulário preserva `24` perante `0` e `200`.
- Teste sintético com telefone fictício dentro de uma transacção revertida: pausa de 23 h mantém-se pausada; `isPaused` simples com 25 h não altera a linha; pausa de 25 h com nova mensagem retoma (`paused = 0`, `auto_resume_timeout`, `human_takeover = 0`); com a auto-retoma desligada, 25 h mantém-se pausada; com prazo de 30 h, 25 h mantém-se e 31 h retoma. Resultado: aprovado.
- As conversas reais em atendimento humano ficaram inalteradas e não ficaram dados sintéticos. Nenhuma mensagem WhatsApp foi enviada.

### 5.59 Alternativas proactivas ao cliente quando o parceiro recusa a disponibilidade (26/12/2026)

**Pedido.** Quando há uma recusa de disponibilidade, enviar proactivamente ao cliente opções de alternativas.

**Inventário (Configuração Primeiro).** O aviso de recusa ao cliente é enviado pelo WhatsApp 501 em `KiesseClientDecisionNotifier` (chamado por `AvailabilityApprovalWorkflow` após a decisão do parceiro), com texto livre dentro da janela de 24 horas e o template UTILITY aprovado `kiesse_booking_declined_or_expired` fora dela. Não existia qualquer mecanismo de sugestão de alternativas nem parâmetros associados. A lacuna foi coberta por desenvolvimento, com quatro parâmetros editáveis no painel WhatsApp.

**Parâmetros editáveis no painel WhatsApp** (SettingClass, formulário, validação e auditoria em KiesseSettingsManager / `kiesse_setting_audit_logs`):
- `kiesse_declined_alternatives_enabled` = `1` (interruptor 0/1, omissão 1)
- `kiesse_declined_alternatives_limit` = `3` (inteiro 1–5, omissão 3). Os valores 0, 6, 9, texto e decimais são rejeitados e o valor anterior é preservado.
- `kiesse_declined_alternatives_email_enabled` = `1` (interruptor 0/1, omissão 1)
- `kiesse_declined_alternatives_template` = `kiesse_booking_declined_alternatives` (nome de template validado)

**Desenvolvimento.**
- Novo `KiesseAlternativeSuggestionsService`: para a reserva recusada, lê anúncios publicados (`status = publish`, `deleted_at` nulo) do mesmo tipo de serviço (espaços, hotéis, barcos, tours, carros, eventos), excluindo o anúncio recusado. Prefere a mesma localização e completa com outros anúncios publicados do mesmo tipo se não houver suficientes. Ordena pelo preço efectivo (`COALESCE(NULLIF(sale_price, 0), price)`; nos barcos, `min_price`, `price_per_day`, `price_per_hour`) mais próximo do preço do anúncio recusado. Devolve título, preço em Kz e URL pública real (`/space/{slug}`, `/hotel/{slug}`, `/boat/{slug}`, `/tour/{slug}`, `/car/{slug}`, `/event/{slug}`). Inclui formatadores para WhatsApp, para o parâmetro compacto do template (linha única, sem quebras de linha nem tabulações, máximo 450 caracteres, retirando alternativas inteiras em vez de cortar uma ligação) e para email HTML e texto simples.
- `KiesseClientDecisionNotifier`, apenas em `rejected` e com a funcionalidade activa e alternativas encontradas:
  - janela de 24 horas aberta: a mensagem de recusa passa a incluir a lista de alternativas e o convite a responder com a opção preferida;
  - janela fechada: tenta o template configurado em `kiesse_declined_alternatives_template` (`pt_PT`, 4 parâmetros); se a Meta devolver erro (por exemplo, template ainda pendente), usa automaticamente o template aprovado de recusa `kiesse_booking_declined_or_expired`;
  - email proactivo (se `kiesse_declined_alternatives_email_enabled = 1` e o email da reserva for válido): HTML com versão em texto simples, formal, com as alternativas e ligações, contactos comerciais e fecho «Com os melhores cumprimentos». Qualquer falha de email é registada sem bloquear o WhatsApp.
- A idempotência existente por reserva e decisão mantém-se; com a funcionalidade desligada, o comportamento anterior fica inalterado.

**Template Meta.** `kiesse_booking_declined_alternatives` submetido na WABA 501: `pt_PT`, categoria `UTILITY`, id `29089930184019896`, estado `PENDING` no momento da submissão.

**Backups:** ficheiros alterados com sufixo `.bak-20261226-declined-alt`; definições anteriores em `storage/logs/mba88-core-settings-pre-declined-alt.json` com permissões 600.

**Verificação:**
- `php -l` sem erros nos ficheiros PHP alterados e criados; o Blade das definições compila e a vista renderiza os quatro campos.
- Consulta directa para uma reserva recusada de espaço em Luanda: três espaços publicados em Luanda, ordenados pelo preço mais próximo, com URLs públicas que respondem HTTP 200.
- Teste sintético do notificador com cliente WhatsApp simulado, dentro de uma transacção revertida: janela aberta inclui as alternativas; janela fechada usa o template de alternativas quando aceite; quando a Meta o recusa, usa o template aprovado de recusa; com a funcionalidade desligada mantém-se o comportamento anterior; com o email desligado não há email; a segunda chamada é tratada como duplicado. Registos de decisão reais inalterados e nenhuma mensagem WhatsApp enviada.

### 5.60 Administração do CRM, vigia diária, escalonamento comercial e fecho do ciclo de recusas com alternativas (26/12/2026)

**Contexto.** Em 26/12/2026 a gestão atribuiu ao assistente o papel de Administrador do CRM (`crm.mbanji.ao`) e pediu o fecho operacional do ciclo de recusas de disponibilidade com alternativas ao cliente. Esta secção regista o modelo operacional adoptado e o estado verificado no final do dia. Não houve desenvolvimento novo: todas as acções usaram funcionalidades e parâmetros já existentes (regra permanente **CONFIGURAÇÃO PRIMEIRO**).

**1. Administração do CRM e rotina automática de vigia.**
- O assistente acompanha a caixa de entrada do CRM para não deixar mensagens de clientes ou anfitriões por responder, respeitando a mbanji.ao como emissor único Meta.
- Foi criada uma rotina automática de vigia diária, executada entre as `08:00` e as `20:30 WAT`, que revê as conversas com mensagens recebidas sem resposta e os pedidos de disponibilidade pendentes.
- A vigia usa deduplicação local (registo das mensagens e eventos já tratados) para não repetir alertas nem voltar a partilhar a mesma resposta.

**2. Escalonamento à equipa comercial exclusivamente via WhatsApp Web.**
- Os avisos operacionais à equipa comercial são enviados exclusivamente pelo WhatsApp Web, nunca pela API da Meta, e apenas com autorização da gestão quando se trata de mensagens de saída.
- Regra permanente: qualquer resposta de um anfitrião é partilhada com o cliente em causa, e a equipa comercial é avisada de que o anfitrião já foi contactado e respondeu, com o resultado dessa resposta.

**3. Templates da WABA 501 aprovados pela Meta.**
- `kiesse_booking_declined_alternatives`: estado `APPROVED`, categoria `UTILITY` (ver secção 5.59).
- `kiesse_retomar_atendimento`: estado `APPROVED`, categoria `MARKETING` (submetido inicialmente como `UTILITY`, ver secção 5.58).
- Sincronização no CRM: a lista «Modelos» do `crm.mbanji.ao` lê a tabela local `message_templates`, preenchida pela acção «Sincronizar» (`POST /api/whatsapp/templates/sync`), que exige uma sessão de administrador do CRM. No fecho desta secção os dois templates ainda não constavam de `message_templates`; a sincronização fica pendente de um clique em «Sincronizar» por um administrador autenticado. Não foram inseridas linhas manualmente.

**4. Fecho do ciclo de recusas com alternativas.**
- As reservas recusadas pelo parceiro foram encerradas (reservas canceladas e aprovações rejeitadas, sem aprovações pendentes) e os clientes receberam a recusa com alternativas pela 501.
- A conversa de cliente que permanecia em pausa por atendimento humano após uma falha técnica foi reactivada na mbanji.ao com a transição de retoma manual já existente (`KiesseHandoffService::setPaused` com `paused = 0` e `reason = 'manual_resume'`) e a reposição de `whatsapp_sessions.human_takeover = 0`, sem o que a Kiesse continuaria bloqueada. O evento de espelho `handoff_state` (`paused = false`) foi entregue ao CRM com HTTP 200.
- Verificação posterior: na mbanji.ao a linha de handoff está com `paused = 0` e a sessão com `human_takeover = 0`; no CRM, `kiesse_channel_handoffs` mostra `paused = false` (`confirmed`) e `conversations.ai_autoreply_disabled = false`. A auto-retoma configurável de 24 horas (secção 5.58) mantém-se activa.
- Nenhuma mensagem WhatsApp ou email foi enviado nesta operação de fecho.
