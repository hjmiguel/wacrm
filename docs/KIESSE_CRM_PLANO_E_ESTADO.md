[... earlier output omitted: 512 lines, 69303 characters dropped from the start ...]
| `hotel` | #18 | 100.000,00 AOA | 100,00 AOA | 100.100,00 AOA | `200` | OK | Nenhum (OK) |
| `tour` | #17 | 260.000,00 AOA | 100,00 AOA | 260.100,00 AOA | `200` | OK | Nenhum (OK) |
| `event` | #148 | 34.176,00 AOA | 100,00 AOA | 34.276,00 AOA | `200` | OK | Nenhum (OK) |
| `boat` | #14 | 500.000,00 AOA | 0,00 AOA | 500.000,00 AOA | `200` | OK | Nenhum (OK) |
| `car` | #15 | 105.000,00 AOA | 300,00 AOA | 105.300,00 AOA | `200` | OK | Nenhum (OK) |

- **Protecção de dados na BD:** nos 6 testes, token bruto (43 chars) e contacto não aparecem em claro na tabela (`token_hash = SHA-256` verificado).
- **Fallback sem fotografias:** renderização validada com lista vazia de fotos (`gallery-fallback` Mbanji apresentado correctamente).
- **Revalidação (`POST /kiesse/cotacao/{token}/revalidar`):** validada com cookie + CSRF real (`HTTP 200`, `ok: true`, `price_changed: false`, total `900.300 AOA`), sem criar reservas.
- **Inexistência de rota transaccional:** `POST /kiesse/cotacao/{token}/reservar` devolveu `HTTP 405`.
- **Estados de erro e revogação:** token adulterado → `HTTP 404` (`noindex, nofollow`); token expirado → `HTTP 410` e actualizado para `status=expired` na BD; token revogado via `revoke()` → `HTTP 410`.
- **Limpeza e integridade final:** 7/7 tokens de teste removidos (`kiesse_quote_tokens = 0` linhas), `bc_bookings = 109` (inalterado), `bc_booking_payments = 15` (inalterado), `https://mbanji.ao/robots.txt` contém `Disallow: /kiesse/cotacao`, `https://mbanji.ao` `HTTP 200`, `https://crm.mbanji.ao/api/health` `HTTP 200`, `KIESSE_QUOTE_VIEWER_ENABLED=false`.

### 5.11 P1.V.3 — Unificação Rent-a-Car/preço oficial, `quote_event` v1 (CRM + `mbanji.ao`) e aviso WhatsApp pós-reserva web (20/12/2026, 01:30–01:48 WAT)

Após aprovação explícita do proprietário em 20/12/2026 às 01:23 WAT para avançar com as três frentes, foram concluídas e validadas em isolamento tanto a parte do CRM (`hjmiguel/wacrm`) como todas as três frentes no servidor `mbanji.ao`, com backups `.bak-20261220` prévios e todas as bandeiras desligadas por omissão:

- **Frente 1 (`mbanji.ao`) — Unificação do `CrmClientBookingService` (Rent-a-Car + preço oficial):**
  - Ficheiros actualizados (com backups `.bak-20261220`): `modules/Whatsapp/Controllers/CrmBusinessClientBookingController.php` e `modules/Whatsapp/Services/CrmClientBookingService.php`.
  - Adicionado suporte completo a **Rent-a-Car (`car`)** via `CarOfferAdapter` (incluindo parâmetro opcional `number` validado em `validPrepareArgs`), preservando intactas as restantes 5 categorias (`hotel`, `space`, `tour`, `event`, `boat`).
  - Substituída a estimativa local `estimateAmountMinor` pelo cálculo oficial `BookingCoreBridge::quote()` em `prepare()` e adicionada validação de divergência de total em `execute()` através de `BookingCoreBridge::withExpectedTotal()` (devolvendo `price_changed` e revertendo a transacção em caso de alteração de preço entre `prepare` e `execute`), mantendo HMAC-SHA256, allowlist piloto, anti-auto-reserva, dupla confirmação (`confirmed=true`) e idempotência persistente (`kiesse_crm_booking_idempotency`).
- **Frente 2 (CRM `hjmiguel/wacrm` + `mbanji.ao`) — Suporte completo a `quote_event` v1:**
  - **CRM (`hjmiguel/wacrm`, branch `kiesse/quote-event-mirror`, commit `48d4c904`, sem merge em `main`):** `src/lib/kiesse/native-mirror.ts`, `src/app/api/kiesse/mirror/route.ts` e `supabase/migrations/079_kiesse_quote_events.sql` (tabela append-only `public.kiesse_quote_events` com RLS e chave única `(account_id, quote_id, action)`). Validação local: `tsc` 0 erros, ESLint 0 erros, Vitest **187/187 ficheiros / 2086/2086 testes**, Next.js build **60/60 páginas**.
  - **`mbanji.ao` (com backups `.bak-20261220`):** adicionada a bandeira `events_enabled` (`KIESSE_QUOTE_EVENTS_ENABLED=false` por omissão) em `config/kiesse_quote_viewer.php`, método `KiesseMessageMirror::quoteEvent()` em `modules/Whatsapp/Services/Crm/KiesseMessageMirror.php` (payload alinhado a 100% com `MirrorQuoteEvent` v1 do CRM, sem PII em texto limpo e com deduplicação por `event_key`) e hooks de `quote_viewed` e `quote_expired` em `modules/Whatsapp/Controllers/KiesseQuoteViewerController.php`.
- **Frente 3 (`mbanji.ao`) — Auditoria de acesso no checkout web + aviso WhatsApp pós-reserva atrás de bandeira:**
  - **Estado exacto do login no checkout web (verificado sem alterar `core_settings`):** `core_settings.booking_guest_checkout` encontra-se vazio (`""`), pelo que `is_enable_guest_checkout()` devolve falso; `BookingController::addToCart()` permite adicionar ao carrinho como visitante, mas tanto `GET /booking/{code}/checkout` (`validateCheckout`, redireccionando para `login`) como `POST /booking/doCheckout` (`validateDoCheckout`, devolvendo `HTTP 401`) e `GET /booking/{code}` (`detail`) **já exigem autenticação obrigatória** em produção.
  - **Aviso WhatsApp para reservas do site (bandeira desligada por omissão):** criados `config/kiesse_site_booking_whatsapp.php` (`KIESSE_SITE_BOOKING_WHATSAPP_ENABLED=false` + `pilot_allowlist`), `modules/Whatsapp/Services/KiesseSiteBookingNotificationService.php` e `modules/Whatsapp/Listeners/SendKiesseSiteBookingWhatsapp.php`, e registados os hooks em `modules/Whatsapp/ModuleProvider.php` (`BookingCreatedEvent`) e em `modules/Booking/Controllers/BookingController.php` (percurso de pedido de disponibilidade em `doCheckout`). Exclui automaticamente reservas originadas na Kiesse WhatsApp/CRM (`kiesse_source=whatsapp` ou `kiesse_crm_client_pilot=1`), aplica deduplicação por `booking_id` (`bc_booking_meta`), e formata mensagem formal em português com `#ID`, serviço, datas, pessoas/hóspedes, total oficial em AOA e aviso explícito de que **aguarda confirmação do proprietário e ainda não deve efectuar pagamento** (a referência Multicaixa só segue após confirmação).
- **Validação isolada na `mbanji.ao` (01:44–01:47 WAT):**
  - `php -l`: **10/10** ficheiros PHP criados/alterados sem erros de sintaxe.
  - **Suite isolada em transacção revertida (`Event::fake()` / `Mail::fake()` / `Queue::fake()` + cliente WhatsApp simulado, zero chamadas à Meta): 24/24 testes aprovados**, cobrindo:
    - Frente 1 (12/12): validação de `car` e `number`, cotação oficial Rent-a-Car (`105.300,00 AOA`), bloqueio anti-auto-reserva, divergência de preço em `prepare`, `prepare` + `execute` com `confirmed=true`, replay idempotente com o mesmo `booking_id` e bloqueio por divergência de preço entre `prepare` e `execute` (`price_changed`).
    - Frente 2 (5/5): `events_enabled=false` gera 0 linhas no outbox; `events_enabled=true` gera `quote_viewed` 100% conforme `MirrorQuoteEvent` v1, deduplica replay e emite `quote_expired`.
    - Frente 3 (6/6): `booking_guest_checkout` desactivado; `enabled=false` gera 0 envios; `enabled=true` envia aviso formal com dados reais e aviso de não pagamento; replay deduplicado por `booking_id`; exclusão de reserva WhatsApp/CRM; bloqueio por `pilot_allowlist`.
    - Limpeza (1/1): baseline de BD intacto após rollback.
- **Estado final verificado (01:47 WAT):**
  - Bandeiras por omissão: `KIESSE_QUOTE_VIEWER_ENABLED=false`, `KIESSE_QUOTE_EVENTS_ENABLED=false`, `KIESSE_SITE_BOOKING_WHATSAPP_ENABLED=false`.
  - Baseline BD intacto: `bc_bookings=110`, `bc_booking_payments=15`, `kiesse_crm_booking_idempotency=0`, `kiesse_quote_tokens=0`, `kiesse_crm_mirror_outbox=645`, `jobs=0`.
  - Saúde HTTP: `https://mbanji.ao` em `HTTP 200`, `https://crm.mbanji.ao/api/health` em `HTTP 200` (`{"status":"ok","version":"0.8.0","checks":{"database":"ok"}}`). ProxyPay (`11367`), titularidade Meta (`501`/`050`) e `core_settings` intocados; zero mensagens enviadas a terceiros.

### 5.12 Publicação do `quote_event` v1 no CRM e activação das bandeiras P1.V em modo piloto (20/12/2026, 01:47–01:55 WAT)

Após aprovação do proprietário em 20/12/2026 às 01:46 WAT («Avança»), foi publicado o receptor `quote_event` v1 no CRM e activadas na `mbanji.ao` as três bandeiras P1.V, **exclusivamente para o piloto autorizado** (`<parceiro piloto autorizado>`):

- **CRM (`hjmiguel/wacrm`) — PR e squash-merge:**
  - Criada a [PR #16](https://github.com/hjmiguel/wacrm/pull/16) (`kiesse/quote-event-mirror` → `main`, head `48d4c904`, estado `mergeable: clean`, 5 ficheiros: `native-mirror.ts`, `route.ts`, testes e migration `079`).
  - Squash-merge concluído: `main` em [`7c894ca5`](https://github.com/hjmiguel/wacrm/commit/7c894ca51d5b80e612d55860d2f667488d020b4c) (01:48 WAT).
- **Supabase (`wddeqfxmtucuzlqtpaxg`) — migration `079_kiesse_quote_events.sql`:** aplicada de forma transaccional (antes inexistente). Verificado: tabela `public.kiesse_quote_events` criada com **RLS activa**, índices `kiesse_quote_events_account_occurred_idx`, `kiesse_quote_events_contact_idx` e índice único de idempotência `kiesse_quote_events_idempotency (account_id, quote_id, action)`, constraints de `action`, `category`, `schema_version`, `quote_id`, `object_id`, `booking_id`, `channel` e `contact_phone_hash`; sem policies (acesso directo negado a `anon`/`authenticated`, que também não têm privilégios na tabela); função `mirror_kiesse_quote_event` `security definer` executável apenas por `service_role`; `redeem_invitation` actualizada para preservar o histórico `kiesse_quote_events` (conteúdo anterior igual ao de `076`, apenas com a nova tabela acrescentada). Nota: `service_role` mantém os privilégios por omissão do schema sobre a tabela (apenas lado servidor).
- **Hostinger (`crm.mbanji.ao`) — auto-deploy:** build/deploy `01a290eb-f777-7ec8-9a2e-2e5f952f36db` do commit `7c894ca5` em `main`, estado **completed** (01:49 WAT). `GET https://crm.mbanji.ao/api/health` → `HTTP 200` (`{"status":"ok","version":"0.8.0","checks":{"database":"ok"}}`).
- **`mbanji.ao` — bandeiras P1.V em modo piloto:**
  - Backup prévio: `.env.bak-20261220-p1v-pilot` (cópia idêntica, permissões `600`).
  - Nomes confirmados nos ficheiros de configuração: `KIESSE_QUOTE_VIEWER_PILOT_ALLOWLIST` (`config/kiesse_quote_viewer.php`) e `KIESSE_SITE_BOOKING_WHATSAPP_PILOT_ALLOWLIST` (`config/kiesse_site_booking_whatsapp.php`).
  - Acrescentadas apenas variáveis não secretas: `KIESSE_QUOTE_VIEWER_ENABLED=true`, `KIESSE_QUOTE_VIEWER_PILOT_ALLOWLIST=<parceiro piloto autorizado>`, `KIESSE_QUOTE_EVENTS_ENABLED=true`, `KIESSE_SITE_BOOKING_WHATSAPP_ENABLED=true`, `KIESSE_SITE_BOOKING_WHATSAPP_PILOT_ALLOWLIST=<parceiro piloto autorizado>`; restantes linhas do `.env` inalteradas; `php artisan config:clear` executado.
  - Verificação por PHP: `kiesse_quote_viewer.enabled=true`, `kiesse_quote_viewer.events_enabled=true`, `kiesse_quote_viewer.pilot_allowlist` com apenas o piloto; `kiesse_site_booking_whatsapp.enabled=true`, `pilot_allowlist` com apenas o piloto.
  - Allowlist do aviso WhatsApp pós-reserva web (lógica real de `KiesseSiteBookingNotificationService::evaluate`, com normalização de telefone): piloto aceite nos formatos internacional, com `+`/espaços e local de 9 dígitos; números fora da allowlist (ex.: `244999999999`, `999999999` e um número adjacente ao piloto) **rejeitados**. Como a allowlist só é aplicada quando não está vazia, ficou explicitamente preenchida apenas com o piloto.
  - **Limitação registada:** a allowlist `kiesse_quote_viewer.pilot_allowlist` ainda **não é lida por nenhum ponto do código** (a emissão de tokens `KiesseQuoteTokenService::issue()` ainda não está ligada ao carrossel/Kiesse e a página pública depende apenas do token opaco). Na prática, nenhum cliente recebe ligações de cotação enquanto o carrossel não emitir tokens; `kiesse_quote_tokens=0`. Antes de ligar o visualizador ao carrossel, a emissão de tokens deve passar a verificar `enabled` e a allowlist do piloto.
  - `KIESSE_QUOTE_EVENTS_ENABLED` não tem allowlist própria: os eventos só são gerados quando uma página de cotação é aberta/expira, o que depende de tokens emitidos (actualmente nenhum emitido pelo fluxo produtivo).
- **Validação em vivo do receptor `POST https://crm.mbanji.ao/api/kiesse/mirror` (01:49–01:50 WAT):**
  - `quote_event` (`quote_viewed`) sem assinatura → `HTTP 401` (`unauthorized`).
  - `quote_event` com assinatura inválida → `HTTP 401`.
  - `quote_event` (`quote_viewed`) assinado com HMAC-SHA256 válido (segredo usado apenas no servidor, nunca impresso) → `HTTP 200`, `deduplicated:false`, registo criado em `kiesse_quote_events` (workspace Mbanji, `quote_viewed`, categoria `space`, hash de contacto com 64 caracteres, sem telefone em claro).
  - Replay do mesmo evento → `HTTP 200`, `deduplicated:true`, mesmo `event_id`, **1 única linha**.
  - Linha de teste apagada no fim: `kiesse_quote_events=0`.
- **Estado final verificado:** `https://mbanji.ao` `HTTP 200`; `https://crm.mbanji.ao/api/health` `HTTP 200`; token de cotação inexistente → `HTTP 404`; `whatsapp_config` com **0 linhas** no workspace Mbanji (a única linha existente pertence a outro workspace, inalterada); `kiesse_quote_events=0`; `kiesse_quote_tokens=0`; `bc_bookings=110` (baseline); `kiesse_crm_mirror_outbox=645` (baseline); 0 registos de aviso WhatsApp pós-reserva web; ProxyPay (`11367`) e titularidade Meta (`501`/`050`) intocados; zero mensagens WhatsApp enviadas a terceiros.

### 5.13 P1.V — Ligação do carrossel piloto ao visualizador só de leitura (CTA URL «Ver opção») (20/12/2026, 02:15–02:25 WAT)

Após a instrução do proprietário em 20/12/2026 às 02:14 WAT («Continuar»), foi ligado o carrossel piloto da Kiesse Clientes na `mbanji.ao` ao visualizador estritamente só de leitura (`/kiesse/cotacao/{token}`), com a verificação obrigatória de `KIESSE_QUOTE_VIEWER_ENABLED` e `KIESSE_QUOTE_VIEWER_PILOT_ALLOWLIST` na emissão de tokens. A limitação registada na secção 5.12 (allowlist do visualizador ainda não lida pelo código) fica assim resolvida.

**Ficheiros e backups (`.bak-20261220-carousel`, cópias idênticas antes da edição):**

| Ficheiro | Alteração |
|---|---|
| `modules/Whatsapp/Services/KiesseQuoteTokenService.php` (backup `.bak-20261220-carousel`) | Novos `isEnabledForPhone(?string $phone): bool`, `normalizePilotPhone()` e `issueForViewer(...)` (emite apenas se a guarda aceitar o contacto; caso contrário lança excepção sem escrever nada). `issue()` mantém-se inalterado para usos internos/administrativos. |
| `modules/Whatsapp/Services/Offers/QuoteViewerCarousel.php` (**novo**) | Constrói e envia a apresentação com visualizador: carrossel CTA URL (2–6 cartões) ou mensagem `cta_url` isolada (1 oferta); uma única mensagem; limpeza dos tokens emitidos se a emissão ou o envio falhar. |
| `modules/Whatsapp/Services/AgentTools.php` (backup `.bak-20261220-carousel`) | Em `pesquisar_ofertas`, dentro do bloco piloto do carrossel (piloto + `storage/app/kiesse-carousel-pilot.enabled` + dedupe por evento de entrada), chama primeiro `QuoteViewerCarousel::tryPresent(...)`; se devolver `null`, segue exactamente o código anterior. Passa `data_inicio`/`data_fim` da pesquisa como parâmetros da cotação quando existem. |
| `modules/Whatsapp/Controllers/KiesseQuoteViewerController.php` (backup `.bak-20261220-carousel`) | Reversão imediata: com `enabled !== true`, `GET /kiesse/cotacao/{token}` e `POST …/revalidar` respondem `HTTP 410` («Visualização indisponível») sem ler a cotação, mantendo os cabeçalhos de segurança. |

**Guarda de bandeira + allowlist (`isEnabledForPhone`):**
- Exige `config('kiesse_quote_viewer.enabled') === true`.
- Exige allowlist **não vazia**; allowlist vazia **nega todos** (padrão seguro em modo piloto).
- Compara apenas dígitos: `+244 …`, `244…`, `00 244…`, com espaços, e o formato local de 9 dígitos (prefixado com `244`).
- Allowlist actual: apenas o `<parceiro piloto autorizado>` (1 entrada). O fluxo do carrossel só emite tokens através de `issueForViewer()`, que aplica a mesma guarda.
- A abertura de uma ligação já emitida depende do token opaco e da bandeira global; a allowlist controla **quem recebe** ligações.

**Comportamento por caso:**
- **Piloto autorizado, bandeira ligada, 2–6 ofertas elegíveis:** 1 token opaco por cartão e **uma** mensagem `interactive` `type=carousel` (Graph API `v26.0`), com todos os cartões `type: cta_url`, cabeçalho de imagem HTTPS, corpo do cartão ≤ 160 caracteres (título, localização, «Desde … Kz») e `action: {name: 'cta_url', parameters: {display_text: 'Ver opção', url: 'https://mbanji.ao/kiesse/cotacao/{token}'}}`. Sem botões `quick_reply` (os dois modelos nunca se misturam) e sem segunda mensagem.
- **Piloto autorizado, bandeira ligada, 1 oferta elegível:** **uma** mensagem `interactive` `type: cta_url` com imagem de cabeçalho e botão «Ver opção» para `https://mbanji.ao/kiesse/cotacao/{token}`.
- **Oferta sem imagem HTTPS válida:** usa imagem segura de fallback (logótipo público Mbanji em `https://mbanji.ao/uploads/...`, `HTTP 200`), sem partir o carrossel.
- **Bandeira desligada, contacto fora da allowlist, ou falha na emissão de tokens:** `tryPresent` devolve `null` sem emitir tokens (ou apaga os tokens parciais) e mantém-se exactamente a apresentação anterior. Depois de a chamada à Meta ser feita, nunca há reenvio nem queda para a apresentação anterior (evita duplicados); em envio não confirmado, os tokens emitidos são apagados.
- O dedupe existente por evento de entrada (`kiesse:carousel:<hash>`) continua a impedir apresentações repetidas do mesmo evento.

**Validação isolada (transacção revertida, cliente HTTP da Meta simulado com `Http::fake`; zero chamadas reais à Meta): 35/35 aprovados.**

| Verificação | Resultado |
|---|---|
| `isEnabledForPhone` — piloto em 6 formatos (internacional, `+`, espaços, local de 9 dígitos, `00`) | Aceite |
| Números fora da allowlist, vazio/nulo, allowlist vazia | Rejeitados |
| `enabled=false` (incluindo piloto) | Rejeitado |
| `issueForViewer` para contacto fora da allowlist | Recusado, 0 linhas criadas |
| Carrossel multi-oferta via `AgentTools::call('pesquisar_ofertas')` — `space`, `hotel`, `tour`, `boat`, `car` | `carousel_cta_url`, 6 cartões, 1 chamada Meta simulada, todos os cartões `cta_url` «Ver opção», URL sem dados pessoais, sem `quick_reply`; todas as ligações abertas `HTTP 200` com `noindex`/`no-referrer`, sem link `wa.me` e sem botão de reserva |
| Oferta isolada — `event` (única oferta publicada) e `space` (1 oferta) | `single_cta_url`, 1 mensagem `cta_url` «Ver opção», ligação aberta `HTTP 200` |
| Cartões 2, 3 e 6; limite de 6 com mais ofertas | Conforme |
| Fallback de imagem | Imagem segura `HTTP 200` |
| Dedupe do mesmo evento | 1 única mensagem; segunda chamada `already_presented` |
| Reversão: ligação emitida com bandeira ligada → `200`; com `enabled=false` → `GET` e `revalidar` `410`; bandeira religada → `200` | Conforme |
| `enabled=false` (piloto) — `space`, `car` | Carrossel anterior com `quick_reply`, 0 tokens |
| Contacto fora da allowlist — `space`, `car` | Apresentação anterior (fotos/lista), nenhum `cta_url`, 0 tokens |
| Falha na emissão (anúncios inexistentes) | Fallback para apresentação anterior, 0 tokens, 0 chamadas |
| `php -l` nos 4 ficheiros | Sem erros |

**Limpeza e estado final:** `kiesse_quote_tokens=0`; `bc_bookings=110`, `bc_booking_payments=15`, `kiesse_crm_mirror_outbox=645`, `jobs=0` (baseline inalterado); `https://mbanji.ao` `HTTP 200`; `https://crm.mbanji.ao/api/health` `HTTP 200`; token inexistente `HTTP 404`. ProxyPay (`11367`), `whatsapp_config` e titularidade Meta (`501`/`050`) intocados; zero mensagens WhatsApp reais enviadas; ficheiros temporários de teste removidos do servidor.

**Limitações:** a validação foi simulada (payload e abertura das ligações verificados sem envio real); falta ainda o teste interactivo real no WhatsApp do piloto (recepção do carrossel CTA URL e da mensagem isolada no dispositivo). O limite de 6 cartões mantém o do carrossel piloto anterior (a Meta permite até 10).

### 5.14 Emissor de reservas `mbanji.ao → CRM` e gatilho `deal_stage_changed` nas automações do CRM (20/12/2026, 03:15–03:30 WAT)

Em execução dos dois blocos aprovados pela gestão (emissor automático de snapshots de reserva na `mbanji.ao` atrás de bandeira desligada por omissão, e gatilhos reais por mudança de estágio no motor de automações do CRM numa branch/PR dedicada):

- **Bloco 1 — Emissor `mbanji.ao → CRM` (`/api/kiesse/bookings/sync`):**
  - **Backups prévios:** `modules/Whatsapp/ModuleProvider.php.bak-20261220-sync` e `modules/Booking/Services/AvailabilityApprovalWorkflow.php.bak-20261220-sync`.
  - **Ficheiros criados:** `config/kiesse_booking_sync.php` (`KIESSE_BOOKING_SYNC_ENABLED=false` por omissão, `endpoint_url`, `secret`, `timeout_seconds=5`, `test_mode`, `pilot_allowlist`), `modules/Whatsapp/Services/Crm/KiesseBookingSyncService.php` e `modules/Whatsapp/Listeners/SyncKiesseBookingToCrm.php`.
  - **Hooks ligados (tolerantes a falhas, via `DB::afterCommit`):** `BookingCreatedEvent` e `BookingUpdatedEvent` em `modules/Whatsapp/ModuleProvider.php` (cobrindo criação de reservas no site/Kiesse, emissão de referência Multicaixa em `ProxyPayGateway::processUnlocked` e confirmação de pagamento em `Booking::markAsPaid`), bem como `AvailabilityApprovalWorkflow::request()` e `AvailabilityApprovalWorkflow::decide()` (aprovação/recusa do parceiro).
  - **Conformidade com o contrato do CRM:** payload JSON estrito com exactamente as 10 chaves aceites por `parseBookingSnapshot` (`version`, `booking_id`, `role`, `test_mode`, `revision`, `phone`, `approval`, `payment`, `amount_minor`, `has_reference`), invariante pré-pagamento respeitada (`has_reference` e `paid` apenas quando `approval === 'approved'` e `amount_minor > 0`), assinatura `HMAC-SHA256` com prefixo `kiesse-booking-v1.<timestamp>.<rawBody>`, revisão monotónica por `(booking_id, role)` e supressão de reenvios sem mudança de estado.
  - **Validação isolada (`php -l` 5/5 + transacção revertida + `Http::fake()`, zero chamadas reais):** **23/23** verificações aprovadas cobrindo bandeira desligada por omissão (0 chamadas HTTP), estados `pending`, `approved` (com referência), `paid`, `rejected` e `expired` para ambos os pipelines (`clientes` e `parceiros`), supressão de repetição idempotente, validação exacta da assinatura HMAC do CRM e bloqueio de números fora da `pilot_allowlist` (0 chamadas HTTP). Base no baseline (`bc_bookings=110`, `bc_booking_payments=15`, `kiesse_crm_mirror_outbox=667`, `jobs=0`).

- **Bloco 2 — Gatilho `deal_stage_changed` nas automações do CRM (`hjmiguel/wacrm`):**
  - **Branch dedicada:** `kiesse/automation-stage-triggers` criada a partir de `main` (`7c894ca5`), commit [`135e6250`](https://github.com/hjmiguel/wacrm/commit/135e62501517c22433a0e61342f1312b564de022); formulário de criação de PR contra `main` submetido para confirmação do utilizador (sem merge automático e sem alteração em produção).
  - **Implementação:** novo tipo `deal_stage_changed` e `DealStageChangedTriggerConfig` (filtros opcionais `pipeline_id`, `to_stage_id`, `from_stage_id`, `stage_name`) em `src/types/index.ts`, `trigger-meta.ts`, `validate.ts`, `engine.ts` e editor visual (`automation-builder.tsx` + catálogos i18n `en`/`pt`/`es`/`ko`); helper `src/lib/automations/deal-stage-events.ts` com deduplicação idempotente via `automation_logs.trigger_event` (`deal_stage_changed:<deal_id>:<to_stage_id>:rev:<booking_revision>`); hook assíncrono não-bloqueante em `POST /api/kiesse/bookings/sync` (dispara apenas em `state === 'synced'` com mudança efectiva de estágio, ignorando `duplicate`/`stale`/`conflict` e estágios inalterados); e rota autenticada `POST /api/deals/stage-event` ligada às movimentações normais de negócios no CRM (`pipelines/page.tsx` e `deal-form.tsx`).
  - **Validação local na branch:** `npx tsc --noEmit` (**0 erros**), `npm run lint` (**0 erros**), `npm test` Vitest (**189/189** ficheiros, **2100/2100** testes aprovados, incluindo `deal-stage-events.test.ts` e `api/kiesse/bookings/sync/route.test.ts`) e `npm run build` Next.js (**61/61** páginas geradas). Todas as automações Kiesse na BD permanecem `is_active = false` (zero envios).

- **Saúde e isolamento verificados (20/12/2026, ~03:27 WAT):** `https://mbanji.ao` em `HTTP 200`, `https://crm.mbanji.ao/api/health` em `HTTP 200` (`status: ok`, `database: ok`), `KIESSE_BOOKING_SYNC_ENABLED=false`, ProxyPay (`11367`), `whatsapp_config` e canais Meta (`501`/`050`) intactos, zero mensagens enviadas.

### 5.15 Conclusão do desenvolvimento técnico do plano — CRM, `mbanji.ao`, migração 080, runbook e versionamento (20/12/2026, 03:32–03:50 WAT)

Em execução da autorização expressa da gestão para concluir todo o desenvolvimento técnico restante do plano (em ambiente de pré-produção, sem envio de mensagens reais e sem alteração da titularidade dos canais Meta nem do ProxyPay de produção):

- **Bloco 1 — CRM (`hjmiguel/wacrm`, integrado em `main` no commit `e8b334b0` e publicado em `https://crm.mbanji.ao`):**
  - **Gatilho `deal_stage_changed` em produção e automações alinhadas:** integrado `deal_stage_changed` (incluindo hook de `/api/kiesse/bookings/sync` e eventos do painel de negócios). Após backup prévio das tabelas Supabase, as 5 automações Kiesse do ciclo de vida de reservas foram migradas de `tag_added` para `deal_stage_changed` apontando para os `pipeline_id` e `to_stage_id` exactos dos pipelines *Kiesse Clientes — Reservas* e *Kiesse Parceiros — Operações*, mantendo todas as 8 automações com `is_active = false`.
  - **Migração Supabase `080_kiesse_handoff_and_template_scope.sql` aplicada em live:** adicionadas colunas de auditoria de handoff humano em `conversations` (`human_handoff_at`, `human_handoff_by`, `human_handoff_reason` + índice parcial de conversas com IA pausada) e coluna `kiesse_channel` (`'clientes' | 'parceiros' | 'all'`) em `message_templates` com backfill exacto dos 39 templates aprovados (**38** em `clientes` e **1** — `kiesse_partner_new_booking` — em `parceiros`).
  - **Pausa automática de IA em handoff humano (`human_handoff` / `ai_paused`):**
    - Novo módulo `src/lib/kiesse/handoff.ts` com reconhecimento de etiquetas de handoff (`human_handoff`, `atendimento_humano`, `pausar_ia`), assinatura `HMAC-SHA256` (`kiesse-handoff-v1.<timestamp>.<rawBody>`) e sincronização tolerante a falhas para a `mbanji.ao` (`syncHandoffToMbanji`).
    - `GET/POST /api/ai/autoreply/[conversationId]` alargado com registo de `human_handoff_at/by/reason` e sincronização HMAC; pausa automática ao enviar resposta manual de operador (`send-message.ts`) e ao aplicar etiqueta de handoff (`tag-events.ts`).
    - Banner de conversa (`AiThreadBanner`) sempre operacional no Inbox para «Assumir conversa» (pausar IA) e «Devolver à IA», mesmo com auto-reply nativo do CRM desligado.
  - **Separação de catálogo de templates por WABA (`Clientes 501` vs `Parceiros 050`):**
    - Novo módulo `src/lib/kiesse/template-scope.ts` e endpoint local `PATCH /api/whatsapp/templates/[id]/scope` (sem chamadas à Graph API Meta).
    - Filtros e badges por canal WABA em *Definições → Templates*, no *Template Picker* do Inbox e no selector do *Construtor de Automações*.
  - **Painel de funil `quote_event` (P1.V) e saúde operacional (P1):**
    - Novo módulo `src/lib/kiesse/metrics.ts`, endpoint autenticado `GET /api/kiesse/metrics?days=7|30|90` e componente `KiesseOperationsPanel` na página *Agentes → Utilização*, apresentando cotações abertas, pedidos de reserva, cotações expiradas, taxa de conversão, breakdown por categoria, canais espelhados, distribuição de templates por WABA e handoffs humanos activos.
  - **Templates Meta pendentes e Manual de Operação / Cutover P3 / Rollback:**
    - `docs/KIESSE_TEMPLATES_META_PENDENTES.md` + `scripts/kiesse-meta-templates-payload.json` (4 templates `UTILITY` em `pt_PT` prontos para submissão na WABA correcta; nunca `host_booking_created`).
    - `docs/KIESSE_OPERACAO_E_ROLLBACK.md` cobrindo smoke checks, bandeiras graduais, checklist de testes no telemóvel piloto, cutover P3 canal a canal e procedimento de rollback em <2 minutos.
  - **Validação CRM:** `npx tsc --noEmit` (0 erros), `npm run lint` (0 erros), **192/192 ficheiros / 2.107/2.107 testes Vitest aprovados**, build completo Next.js (**62/62 páginas**).

- **Bloco 2 — `mbanji.ao` (`~/domains/mbanji.ao/bc-cms`):**
  - **Suporte nativo a `human_handoff` / `ai_paused`:** criada tabela `kiesse_conversation_handoffs`, `config/kiesse_handoff.php`, `KiesseHandoffService`, `CrmHandoffController` (`POST /api/kiesse/handoff` com validação `HMAC-SHA256` e janela ±300s) e guardas de pausa de IA tanto em **Clientes (501)** (`ProcessInboundMessage.php`) como em **Parceiros (050)** (`WebhookController.php`, mantendo o espelho para o Inbox do CRM). Backups prévios: `.bak-20261220-handoff`.
  - **Activação piloto do emissor de reservas:** backup `.env.bak-20261220-full` gravado; activado `KIESSE_BOOKING_SYNC_ENABLED=true` restrito exclusivamente à allowlist do `<parceiro piloto autorizado>` e `KIESSE_HANDOFF_SYNC_ENABLED=true`.
  - **Versionamento Git local seguro de `bc-cms`:** criado `.gitignore` rigoroso (excluindo `.env*`, `storage/`, `vendor/`, `node_modules/`, `public/uploads/`, `*.bak*`, `*.log`, `*.sql`, chaves/segredos) e commit baseline `6595e31` com **116 ficheiros** e **0 ficheiros sensíveis** rastreados.
  - **Validação `mbanji.ao` e smoke checks ponta-a-ponta:** `php -l` 6/6 sem erros; **16/16 testes isolados** em transacção revertida (HMAC, isolamento de canal `clientes`/`parceiros`/`all`, fail-open, HTTP 401/422/200, flags piloto); baseline intacto (`bc_bookings=110`, `bc_booking_payments=15`, `kiesse_conversation_handoffs=0`, `jobs=0`); ProxyPay (`11367`), `g_proxypay_sandbox`, `whatsapp_config` e canais Meta (`501`/`050`) intactos; zero mensagens reais enviadas. Smoke checks live: `mbanji.ao` `HTTP 200`, `crm.mbanji.ao/api/health` `HTTP 200`, `/kiesse/cotacao/404` `HTTP 404`, `/api/kiesse/handoff` `HTTP 401`, `/api/kiesse/bookings/sync` `HTTP 401`, `/api/kiesse/mirror` `HTTP 401`, `/api/kiesse/metrics` `HTTP 401`, `/api/whatsapp/templates/{id}/scope` `HTTP 401`.

### 5.6 Histórico antes da centralização

Em 17/12 o canal Parceiros na Mbanji passou a usar IA conversacional, identificação por telefone, autenticação por e-mail, consultas à conta, confirmação/recusa, consultas de anúncios e receitas e gestão limitada de preço/disponibilidade. Worker dedicado, allowlist privada e fila com idempotência. O canal Clientes foi preservado. São capacidades do percurso existente na Mbanji, não prova de que já foram transferidas ao CRM. Verificar funcionalidades equivalentes durante a migração, incluindo boas-vindas após autenticação e redireccionamento para WhatsApp.

### 5.7 Testes já registados (histórico, não nova execução)

- 17/12: 36/36 casos determinísticos no canal legado Parceiros: router, assinatura, duplicados, allowlist, filas, autorização, decisão e bloqueio de pagamento; IA em simulação.
- CRM: 7/7 consultas operacionais e 5/5 testes de autenticação/recusa de reservas já decididas; 17 testes de simulação de decisões com transacções revertidas.
- API de escrita: 32 casos transaccionais, 9 casos de controlador, 5 de transporte simulado e 2 verificações de sintaxe; endpoint protegido e desactivado no último teste documentado.
- Estes resultados não equivalem a um ciclo de reserva real ponta a ponta. Repetir suite na versão publicada e registar evidências sanitizadas.

---

### 5.16 Validação operacional, backup Supabase, alinhamento de segredos e correcção de hóspedes (20/12/2026, 09:50 WAT)

**Âmbito:** execução das acções prioritárias do plano de aceitação operacional (Fases 3, 4 e 5, validação de segredos de sincronização, correcção da divergência no número de hóspedes e confirmação do estado P3 desactivado), sem envio de mensagens reais e sem impacto na operação actual.

**1. Fase 3 — CI/CD e migrations (`hjmiguel/wacrm` e Supabase):**
- Workflows GitHub Actions em `main` (`e8b334b0`): `CI` (run `50571857131`) e `Migrations` (run `50571857123`) concluídos com `success`.
- Workflows GitHub Actions na PR #17 (`kiesse/channel-handoff-pilot`, draft, `555361e8`): `CI` (run `50602359535`) e `Migrations` (run `50602359548`) concluídos com `success` (PR mantida em draft até validação de contrato e ensaio interactivo piloto).
- Base de dados Supabase (`wddeqfxmtucuzlqtpaxg`): migrations até `080_kiesse_handoff_and_template_scope.sql` confirmadas em live (`conversations` com colunas `human_handoff_at`/`human_handoff_by`/`human_handoff_reason`/`ai_autoreply_disabled`; `message_templates` com `kiesse_channel` — 38 `clientes`, 1 `parceiros`; 7 tabelas `kiesse_*` presentes).

**2. Fase 4 — Backup completo e recuperável do Supabase:**
- Gerado dump lógico completo (`public` + `supabase_migrations`, `pg_dump --no-owner --no-privileges`) comprimido e protegido (`chmod 600`) fora do repositório público (`/workspace/mbanji-backups/supabase-wacrm-20261220.sql.gz`).
- Integridade validada: `gzip -t` OK, `172.290` bytes (`168,3 KiB`), `8.021` linhas, `45` instruções `CREATE TABLE`, `45` instruções `COPY`, checksum SHA-256 `c2a8e7864de878dac63ca25acab74bfda570d2ddee7d851433df78d44fba4808`.

**3. Fase 5 — Publicação controlada na Hostinger (`crm.mbanji.ao`) e alinhamento de segredos de sincronização:**
- Publicação Hostinger verificada: build `01a29155-7f52-781c-81cb-9a9e7ad34325` em estado `completed` (`2026-12-20 03:44 WAT`), branch `main`, commit `e8b334b03e904199eaf808a82a9797b009ef9c75`. Saúde live: `GET https://crm.mbanji.ao/api/health` → `HTTP 200` (`database: ok`), `HEAD https://mbanji.ao/` → `HTTP 200`.
- Segredos de sincronização alinhados e validados por comparação de hash truncado (backups `.env.bak-20261220-secrets` em ambos os lados; nenhum valor exposto):
  - `mbanji.ao → CRM` (`/api/kiesse/bookings/sync`): `KIESSE_BOOKING_SYNC_SECRET` alinhado em `bc-cms/.env` com o segredo activo em `crm.mbanji.ao` (`len=64`, hash consistente em ambos os lados; assinatura inválida rejeitada com `HTTP 401`).
  - `CRM → mbanji.ao` (`/api/kiesse/handoff`): `KIESSE_HANDOFF_SYNC_URL` (`https://mbanji.ao/api/kiesse/handoff`) e `KIESSE_HANDOFF_SYNC_SECRET` configurados e alinhados nos dois lados (`len=64`, hash consistente; handshake HMAC validado em live: assinatura inválida → `HTTP 401`, assinatura válida → autenticado e validado pelo contrato sem escrita de lixo). Nota operacional: reiniciar/redeployar o processo Node.js em `crm.mbanji.ao` antes do ensaio interactivo de handoff para garantir recarga das novas variáveis de ambiente em memória.
  - Restantes segredos partilhados (`KIESSE_MIRROR_SECRET`, `KIESSE_BRAIN_SECRET`, `KIESSE_CRM_BUSINESS_SECRET`, `KIESSE_CRM_DECISION_SECRET`, `KIESSE_CRM_CLIENT_BOOKING_SECRET`): todos confirmados alinhados (`len=64`).

**4. Correcção da divergência no número de hóspedes (`mbanji.ao` / `bc-cms`):**
- Causas identificadas: (i) `AgentTools.php` e `ClientBookingReview.php` podiam divergir entre `hospedes` e `adultos + criancas` quando ambos eram enviados com sobreposição (ex.: `hospedes=2, adultos=2, criancas=1`); (ii) `SpaceOfferAdapter.php` descartava `dates['adults']`/`dates['children']` e fixava `children=0`; (iii) `KiesseQuoteTokenService.php` ignorava `children` em `calculateOfficialQuote()` enquanto `buildSummaryRows()` incluía `adults + children`.
- Correcção aplicada (backups `.bak-20261220-guests`, commit local `bc-cms` `2448914`): criado `KiesseGuestNormalizer` garantindo o invariante `adults + children === total_guests` em `AgentTools.php`, `ClientBookingReview.php`, `SpaceOfferAdapter.php` e `KiesseQuoteTokenService.php`.
- Validação: `php -l` `5/5` sem erros; `10/10` testes unitários de normalização PT/EN; teste integrado em transacção revertida (`SpaceOfferAdapter` + `BookingCoreBridge::quote` + `Space::addToCart` com `hospedes=2, adultos=2, criancas=1`) confirmado com `bc_bookings.total_guests = 3` e `bc_booking_meta` (`adults=2, children=1`) e rollback limpo.

**5. Confirmação P3 desactivado e integridade operacional:**
- Workspace `reserva@mbanji.ao` no CRM com `whatsapp_config = 0`; todas as `8` automações com `is_active = false`; `KIESSE_BOOKING_SYNC_PILOT_ALLOWLIST` restrita a `1` contacto piloto; ProxyPay produção intacto (`g_proxypay_entity_id = 11367`, `g_proxypay_enable = 1`, `g_proxypay_sandbox = ""`); zero mensagens reais enviadas.

**6. Estado do checklist de aceitação operacional (6/13 concluídos, 7/13 pendentes de testes interactivos no piloto ou aprovação externa Meta):**
- `[x]` CI/CD e migrations aprovadas
- `[x]` Backup recuperável da base de dados
- `[x]` Publicação controlada na Hostinger
- `[x]` Correcção da divergência no número de hóspedes
- `[x]` Validação dos segredos de sincronização
- `[x]` Confirmação de que o P3 permanece desactivado
- `[ ]` Aprovação de reserva pelo parceiro *(ensaio interactivo no telemóvel piloto)*
- `[ ]` Recusa de reserva pelo parceiro *(ensaio interactivo no telemóvel piloto)*
- `[ ]` Referência Multicaixa após aprovação, em modo de teste *(ensaio interactivo no piloto)*
- `[ ]` Transferência para atendimento humano *(ensaio interactivo no piloto após recarga do processo Node.js em `crm.mbanji.ao`)*
- `[ ]` Devolução da conversa à IA *(ensaio interactivo no piloto)*
- `[ ]` Ausência de mensagens duplicadas *(confirmação em tráfego interactivo piloto)*
- `[ ]` Aprovação dos quatro templates Meta *(submissão e aprovação externa na Meta)*

### 5.17 Publicação controlada da PR #17, testes live em piloto e verificação dos templates Meta (20/12/2026, 13:28–13:45 WAT)

**1. Integração e publicação da PR #17 (`kiesse/channel-handoff-pilot`, commit `555361e8`):**
- Validada a conformidade do contrato HMAC entre o CRM e `mbanji.ao` (`POST /api/kiesse/handoff`, prefixo `kiesse-handoff-v1`, canal explícito `clientes` | `parceiros`) e confirmados verdes os workflows `CI` (#50602359535) e `Migrations` (#50602359548) sobre `555361e8`.
- Aplicada em live na Supabase a migração aditiva `081_kiesse_channel_handoff.sql` (`public.kiesse_channel_handoffs` + RPC atómica `public.claim_kiesse_channel_handoff`).
- Configurada a variável `KIESSE_HANDOFF_PILOT_PHONE` (restrita ao `<parceiro piloto autorizado>`, sem segredos em código; backup `.env.bak-20261220-pr17`).
- PR #17 marcada pronta e integrada em `main` no commit `f9a6f2343efcce26469acb411f0eb3f07a320fee` (**ponto de reversão:** commit anterior `e8b334b03e904199eaf808a82a9797b009ef9c75`).
- Deploy automático concluído na Hostinger (`01a29155` → `01a29370-47f4-75b2-acef-c8d3ebc84270`, Node.js reiniciado às 13:33 WAT), com `https://crm.mbanji.ao/api/health` (`v0.8.0`, DB `ok`) e `https://mbanji.ao/` em `HTTP 200`, e novas rotas autenticadas (`/api/whatsapp/inbox-transport`, `/api/ai/autoreply/[id]`) a responder `HTTP 401` sem sessão.

**2. Testes controlados em live no piloto (`<parceiro piloto autorizado>`, canais `050` e `501`, sem mensagens a clientes reais):**
- **Correcção detectada durante o ensaio:** na `mbanji.ao`, `KIESSE_BOOKING_SYNC_TEST_MODE` não estava definido (causando `HTTP 422 invalid_event` face ao CRM em modo de teste). Corrigido para `KIESSE_BOOKING_SYNC_TEST_MODE=true` (backup `.env.bak-20261220-sync-testmode` + `php artisan config:clear`).
- **Aprovação de reserva pelo parceiro (`050` + sync CRM):** **PASS técnico em live** — reserva sintética em transacção revertida na `mbanji.ao` sincronizou via HMAC para `https://crm.mbanji.ao/api/kiesse/bookings/sync` (`HTTP 200 synced` em `parceiros` e `clientes`, revisões 1→2), movendo os negócios na Supabase para `Disponibilidade aprovada` e `Aprovada — aguarda pagamento`, com limpeza completa no final. *(Pendente toque interactivo físico no telemóvel piloto.)*
- **Recusa de reserva pelo parceiro (`050` + sync CRM):** **PASS técnico em live** — sincronização HMAC retornou `HTTP 200 synced` em ambos os canais, movendo os negócios para `Disponibilidade recusada` e `Recusada ou expirada`, sem emissão de referência Multicaixa e com limpeza completa. *(Pendente toque interactivo físico no telemóvel piloto.)*
- **Referência Multicaixa em modo de teste (`30037`):** **PASS no invariante pré-pagamento** (`has_reference=false` em pendente/recusada mesmo perante metadado artificial; produção `11367` e `g_proxypay_sandbox=""` 100% intactos); **BLOQUEADO/PENDENTE na emissão HTTP real contra sandbox `30037`** apenas porque `g_proxypay_sandbox_api_key` encontra-se vazio em `core_settings` (sem nunca tocar na entidade de produção `11367`).
- **Assumir conversa (pausa IA) e Devolver à IA (`CRM → mbanji.ao`):** **PASS técnico em live** — webhook HMAC assinado com a configuração de produção do CRM devolveu `HTTP 200` em `clientes` e `parceiros`, provando isolamento por canal (`clientes=PAUSED` sem afectar `parceiros` nem outro utilizador; `parceiros=PAUSED` sem afectar `clientes`), retorno à IA (`ACTIVE`) e lock atómico da RPC `claim_kiesse_channel_handoff` na Supabase, com limpeza total (`0` registos residuais). *(Pendente validação visual/clique no Inbox com telemóvel piloto.)*
- **Ausência de duplicações:** **PASS técnico em live** — deduplicação local (`unchanged`), replay HTTP forçado no CRM devolveu `HTTP 200 {"state":"duplicate"}`, `whatsapp_config = 0` no workspace Mbanji e `8/8` automações com `is_active = false`.

**3. Templates Meta `UTILITY` (`pt_PT`) — sem activar automações:**
- Verificados via Meta Graph API `v26.0` nas respectivas WABAs — **4/4 já presentes e `APPROVED`** na Meta e espelhados na tabela `public.message_templates` da Supabase com o `kiesse_channel` correcto:
  - `kiesse_booking_approved_multicaixa` (`clientes`, ID `2427374768033689`, `APPROVED`)
  - `kiesse_booking_declined_or_expired` (`clientes`, ID `1616389287182281`, `APPROVED`)
  - `kiesse_partner_approval_reminder` (`parceiros`, ID `1863803428104069`, `APPROVED`)
  - `kiesse_partner_payment_confirmed` (`parceiros`, ID `2411195282958248`, `APPROVED`)

**4. Integridade final e preservação:**
- Backup Supabase `/workspace/mbanji-backups/supabase-wacrm-20261220.sql.gz` (`169K`, permissões `600`) preservado intacto (dispensado restauro adicional por decisão do owner).
- Base de dados `mbanji.ao` intacta (`bc_bookings=110`, `bc_booking_payments=15`, `kiesse_conversation_handoffs=0`, `jobs=0`), ProxyPay `11367` intacto, **P3 DESACTIVADO** (`whatsapp_config=0`, `8/8` automações inactivas, `mbanji.ao` único emissor Meta).


### 5.18 Validação interactiva de handoff/isolamento no piloto, auditoria à anomalia do Inbox e preparação de 2 reservas de teste a 0 Kz (20/12/2026, 14:06–14:20 WAT)

**1. Ensaios interactivos executados no WhatsApp piloto e CRM (14:06–14:10 WAT — evidenciados em BD e logs):**
- **Baseline `050` (`K050-20261220-A`, 14:06 WAT):** **PASS** — 1 mensagem inbound (14:06:44 WAT) → 1 única resposta automática (14:06:48 WAT), espelhada no CRM.
- **Baseline `501` (`K501-20261220-A`, 14:07 WAT):** **PASS** — 1 mensagem inbound (14:07:43 WAT) → 1 única resposta automática (14:07:47 WAT), espelhada no CRM.
- **Assumir conversa exclusivamente em `501` (`Clientes`):** **PASS** — estado «Atendimento humano» confirmado; mensagem `K501-20261220-PAUSA` (14:09:04 WAT) entregue e espelhada no CRM com **0 respostas automáticas** (confirmado em `laravel-2026-12-20.log` às 14:09:05 WAT: `Kiesse AI paused by human handoff; skipping auto-reply {"channel":"clientes"}`).
- **Isolamento do canal `050` durante pausa do `501`:** **PASS** — mensagem `K050-20261220-ISOLAMENTO` (14:09:52 WAT) recebeu 1 única saudação às 14:10:05 WAT e foi espelhada no CRM.
- **Devolver conversa à IA no `501`:** **PASS** — estado «IA activa» confirmado; mensagem `K501-20261220-RETOMA` (14:10:53 WAT) recebeu 1 única saudação às 14:10:57 WAT (estado sincronizado confirmado em `kiesse_channel_handoffs` e `kiesse_conversation_handoffs` às 14:10:28 WAT com `paused=false` / `manual_resume`).
- **Ausência de duplicações (handoff/baseline):** **PASS nestes fluxos** (12/12 mensagens na janela 14:00–14:20 WAT pertencem exclusivamente à conversa piloto, sem respostas duplicadas). *Ainda por validar nas notificações interactivas de aprovação/recusa de reservas.*

**2. Auditoria à anomalia reportada no Inbox (troca de conversa ao abrir pelo URL antes de confirmar handoff):**
- **Supabase `public.kiesse_channel_handoffs`:** exactamente **1 registo** no total, exclusivamente da conversa piloto (`channel=clientes`, `paused=false`, `sync_status=confirmed`); **0 registos fora do piloto**.
- **`mbanji.ao` `kiesse_conversation_handoffs`:** exactamente **1 registo** no total, exclusivamente do `<parceiro piloto autorizado>` (`channel=clientes`, `paused=0`, `reason=manual_resume`); **0 registos fora do piloto**.
- **Supabase `public.conversations` (janela 14:00–14:25 WAT):** duas conversas fora do piloto tiveram apenas `updated_at` tocado às 14:05:36 e 14:07:33 WAT (`unread_count=0`, abertura passiva no Inbox), mantendo `human_handoff_at=NULL`, `human_handoff_by=NULL`, `assigned_agent_id=NULL` e `0` mensagens enviadas. **Conclusão:** zero alterações de handoff ou envios fora do piloto.

**3. Preparação de 2 registos sintéticos de teste a `0 Kz` pendentes de decisão (para ensaio interactivo de aprovação e recusa):**
- Inseridos directamente em `bc_bookings` e `bc_booking_availability_approvals` (sem eventos Eloquent, **0 mensagens expedidas**, **0 pagamentos**, **0 jobs**, sem afectar inventário real: alojamento interno `object_id=133` em estado `draft` a `0.00 Kz`, `vendor_id=7`, `customer_id=180` interno distinto do parceiro, datas distantes em Novembro 2027, `beforeCheckout` validado sem bloqueio):
  - **Reserva `#1000127`** (`approval_id=41`, `2027-11-10` → `2027-11-12`, `0 Kz`, `status=processing` / `pending`) — reservada para **APROVAR** visualmente pelo operador no `050`.
  - **Reserva `#1000128`** (`approval_id=42`, `2027-11-15` → `2027-11-17`, `0 Kz`, `status=processing` / `pending`) — reservada para **RECUSAR** visualmente pelo operador no `050`.
- Consulta read-only de pendentes do `050` confirmou exactamente `[1000127, 1000128]`. Nenhuma decisão foi executada automaticamente.

**4. Integridade e itens ainda pendentes:**
- **P3 DESACTIVADO** (`whatsapp_config=0` no workspace Mbanji `reserva@mbanji.ao`, `8/8` automações `is_active=false`, `mbanji.ao` único emissor Meta), ProxyPay produção `11367` / `g_proxypay_sandbox=""` intactos, backup Supabase preservado.
- **Pendentes:** (1) execução interactiva pelo operador da aprovação de `#1000127` e recusa de `#1000128` (e confirmação de ausência de duplicações nessas notificações); (2) emissão HTTP sandbox ProxyPay `30037` bloqueada até configuração segura de `g_proxypay_sandbox_api_key` no painel admin.


## 6. Plano de execução restante — ordem obrigatória

**Estado das etapas (19/12/2026):**

| Etapa | Estado |
|---|---|
| P0.1 — Auditoria e estabilização | Concluída (Gate cumprido, 19/12 14:18 WAT — secção 5.4) |
| P0.2 — Validações técnicas (API, protecções, pipelines e reversão) | 16/16 aprovadas (19/12 14:15 WAT — secção 5.4) |
| P0.2 — Testes interactivos (botões do painel e do WhatsApp do piloto) | Parcial — pendente de reautenticação do piloto no WhatsApp 050 e de cenário isolado com total positivo |
| P0.3 — Multicaixa em ProxyPay Sandbox | Gate técnico cumprido (19/12 14:55 WAT — secção 5.5); falta apenas o resumo WhatsApp autorizado no fecho interactivo de P0.2 |
| P1 — Fluxos e automações CRM | Configurada em rascunho/inactiva (19/12 15:18 WAT — secção 5.8); emissor `mbanji.ao → CRM` implementado atrás de `KIESSE_BOOKING_SYNC_ENABLED=false` (23/23 isolado) e gatilho `deal_stage_changed` pronto na branch `kiesse/automation-stage-triggers` (`135e6250`, 2100/2100 Vitest, PR pendente de confirmação — secção 5.14); automações mantidas inactivas |
| P1.V — Visualizador interactivo Kiesse | P1.V.0 concluído (secção 5.9); P1.V.1 + P1.V.2 read-only implementados e validados em isolamento (19/12, 20:36 WAT — secção 5.10); frentes P1.V.3 validadas em isolamento (20/12, 01:47 WAT — secção 5.11); `quote_event` v1 publicado no CRM (PR #16, `7c894ca5`) e 3 bandeiras P1.V activas na mbanji.ao só para o piloto autorizado (20/12, 01:50 WAT — secção 5.12); carrossel piloto ligado ao visualizador só de leitura com CTA URL «Ver opção» e guarda de bandeira + allowlist na emissão de tokens, validado em isolamento 35/35 (20/12, 02:25 WAT — secção 5.13); pendente teste interactivo real no WhatsApp do piloto |
| P2 — Jornada completa de reservas, pagamentos e notificações | Parcial |
| P3 — Transferência controlada do emissor, consolidação e expansão | Pendente |

### P0.1 — Revalidar baseline e preservar canais (fases 0–2)

- [x] Confirmar a versão corrente em Hostinger e GitHub nos dois sistemas, saúde da aplicação e migrations aplicadas. *(19/12, 14:15 WAT — secção 5.4.)*
- [x] Inventariar WABA, aplicação, phone_number_id, subscrição webhook, origem das filas e responsáveis pelos envios do 501 e 050, sem imprimir segredos. *(19/12, 14:15 WAT: 501 e 050 `CONNECTED`/`GREEN`, template `kiesse_partner_new_booking` `APPROVED`, outbox 247/247 entregue — secção 5.4.)*
- [x] Confirmar perfis, associação ao workspace Mbanji, AOA e motor IA no painel; verificar permissões do administrador e operadores. *(19/12, 14:15 WAT — secção 5.4.)*
- [x] Confirmar flags de escrita e allowlist apenas para o número piloto autorizado; verificar que o 501 e 050 nativos continuam activos conforme o baseline. *(19/12, 14:15 WAT: flags restritas ao piloto e `whatsapp_config` vazio no workspace Mbanji — secções 5.3 e 5.4.)*
- [x] Inventariar automações, fluxos, disparos e workers que podem emitir mensagens; garantir exclusividade por canal. *(19/12, 14:15 WAT: 2 automações inactivas, 2 fluxos em rascunho, 0 broadcasts/webhooks, 1 emissor por canal — secção 5.4.)*
- [x] Guardar backups selectivos de código/configuração, schema, estados de fila e recibos; validar plano de reversão e procedimento de reconciliação. *(19/12, 14:16 WAT: backups JSON/env guardados e ensaio de reversão validado com `HTTP 503 disabled` → restauro `HTTP 200` — secção 5.4.)*
- [x] Guardar evidências sanitizadas e actualizar o preflight. *(19/12, 14:18 WAT — secção 5.4.)*

**Gate (CUMPRIDO em 19/12, 14:18 WAT):** inventário completo, backups recuperáveis, um único emissor por canal, CRM sem envio concorrente, saúde verificada.

### P0.2 — Validar reservas e decisões reais no painel (fases 3–5)

- [ ] Confirmar identidade do piloto pelos percursos normais, não forçar a sessão na base de dados. Verificar expiração, uso único, limites de e-mail, retorno ao WhatsApp e boas-vindas/menu uma única vez.
- [ ] Seleccionar cenário interno com oferta elegível, cliente e parceiro distintos, datas válidas, inventário disponível e total positivo em AOA; isolar do catálogo público e de cobranças reais por ambiente de teste autorizado.
- [ ] No painel **Agentes > Kiesse Clientes**, seleccionar oferta, datas, pessoas e consultar cotação do servidor. Apresentar resumo e pedir confirmação explícita.
- [ ] Executar o pedido uma vez: validar número único, aprovação pendente, pagamento por efectuar, ausência de referência Multicaixa.
- [ ] Repetir o mesmo ticket, duplo clique, reentrega e concorrência; confirmar uma única reserva lógica, uma única entrada de auditoria e resultado idempotente. Não repetir automaticamente uma execução de resultado incerto.
- [ ] Validar que o pedido chega ao parceiro associado e que o resumo apresenta número, serviço, datas, pessoas, valor e estado. Testar canal de e-mail e WhatsApp dentro de sandbox/piloto autorizado.
- [ ] No painel **Kiesse Parceiros**, preparar e executar confirmação de uma reserva de teste e recusa de outra. Exercitar igualmente os botões no WhatsApp do piloto, sem activar segundo emissor. *(19/12: aprovação #1000085 e recusa #1000087 feitas apenas pela API de decisão, com total 0 Kz; botões do painel do CRM e do WhatsApp ainda por exercitar.)*
- [ ] Repetir decisões; validar autorização, propriedade, estado, prazo, indisponibilidade concorrente e ausência de alteração após repetição.
- [x] Testar que o pipeline Clientes e Parceiros reflectem a mesma reserva e correm sem cartões duplicados. *(19/12, 14:15 WAT: validado em Supabase live via `sync_kiesse_booking` para ambos os papéis `clientes` e `parceiros` com `p_test_mode=true` — 16/16 verificações incluindo replay `duplicate`, transições `pending → approved/rejected`, `stale` e 4 estados inconsistentes rejeitados, com `ROLLBACK` limpo — secção 5.4.)*
- [x] Testar ausência de referência em estados pendente, recusado, expirado e em reserva própria. *(19/12, 14:15 WAT: confirmado via API live `payment_status` em `#1000084`/`#1000045`, isolamento de propriedade em `#1000085`, bloqueio `isSelfBooking()` e rejeição na BD de `has_reference=true` em `pending`/`rejected` — secção 5.4.)*
- [x] Confirmar registos e estados na Mbanji, CRM e auditoria; testar reversão e regressão do 501 sem interromper o legado. *(19/12, 14:16 WAT: ensaio de reversão concluído sem interrupção do 501/050 nem de `mbanji.ao`/`crm.mbanji.ao` — secção 5.4.)*

**Gate:** zero duplicações observadas, zero acesso cruzado, zero pagamentos antecipados, uma única transição válida por reserva, auditoria consistente, sem alteração de tráfego real não autorizado e aprovação expressa para o próximo passo.

### P0.3 — Multicaixa com valor positivo em ambiente sandbox (fase 5)

- [x] Obter token ProxyPay Sandbox dedicado por canal seguro; não copiar/usar credencial de produção. *(19/12, 14:50 WAT: credencial sandbox dedicada recebida para entidade temporária `30037`, sem tocar na produção `11367` — secção 5.5.)*
- [x] Configurar gateway/contexto isolado de teste, com endpoint sandbox, entidade de teste e callback autenticado. Não mudar globalmente o modo do gateway de produção. *(19/12, 14:54 WAT: contexto isolado em memória sobre `https://api.sandbox.proxypay.co.ao`, `core_settings` intacto — secção 5.5.)*
- [x] Validar o montante real da cotação em AOA e aprovação explícita do parceiro antes de chamar o gateway. *(19/12, 14:54 WAT: 8/8 guardas pré-emissão aprovados com 0 chamadas HTTP — secção 5.5.)*
- [x] Gerar uma referência de teste com valor positivo, validar entidade, referência, montante, prazo e correlação com booking_id. *(19/12, 14:54 WAT: entidade `30037`, referência `423331819`, `15.000,00 AOA`, validade `21/12/2026 14:54 WAT` — secção 5.5.)*
- [x] Repetir emissão, aprovação e callback em concorrência; devolver referência ainda válida em vez de criar outra; resultado incerto requer reconciliação e não reenvio cego. *(19/12, 14:54 WAT: replay de emissão devolveu mesma referência com 0 chamadas extras; replay de callback devolveu `already processed` com 1 pagamento lógico — secção 5.5.)*
- [x] Simular pagamento confirmado pelo provedor de teste e validar assinatura, valor, moeda, identificação, estado e transição única para pago. *(19/12, 14:54 WAT: `POST /payments` HTTP 200, `payment_id=878200000025`, callback validado → `paid` — secção 5.5.)*
- [x] Validar ausência de cobrança em recusa/expiração, divergência de valor, callback inválido ou repetição. *(19/12, 14:54 WAT: assinatura inválida `401`, entidade/montante divergentes `400`, `pending/rejected/expired` bloqueados antes do gateway — secção 5.5.)*
- [ ] Confirmar estado pago e comprovativo no CRM; testar resumo de WhatsApp autorizado, uma única vez. *(19/12, 14:55 WAT: projecção CRM `pending → approved+ref → paid → replay` validada nos dois pipelines em transacção Supabase; falta apenas o envio de resumo WhatsApp autorizado no fecho interactivo de P0.2.)*

**Gate:** **Gate técnico P0.3 cumprido em sandbox (19/12, 14:55 WAT)** — referência única exclusivamente após aprovação, callback validado, um único pagamento lógico, projecção CRM confirmada, sem cobrança real e produção `11367` 100% intacta.

### P1 — Configurar caixa de entrada, canais, fluxos, automações e pipelines no CRM (fases 2 e 5)

- [ ] Configurar no painel os dois canais e a associação a agentes/filas próprias; confirmar histórico de mensagens recebidas, enviadas e estados Meta (enviada/entregue/lida/falha).
- [ ] Usar o identificador da mensagem Meta e a chave de evento de negócio para desduplicar; impor unicidade persistente, transacção e outbox; sem reenvio automático após envio incerto.
- [ ] Medir cobertura do espelho, latência, falhas, histórico em falta, filas pendentes, duplicados, atendimento humano e reconciliação. Definir alarmes e responsáveis.

Criar e validar tudo em rascunho inicialmente.

*(19/12, 15:18 WAT — configuração em rascunho concluída, secção 5.8: 4 fluxos novos em rascunho, 6 automações novas inactivas, 39 templates aprovados registados, 8 etiquetas e 11 respostas rápidas novas. Continuam pendentes: configuração dos canais/caixa de entrada no painel, medição do espelho e ensaio em modo sombra.)*

| Fluxo/automação | Gatilho | Condição e acção |
|---|---|---|
| Identificação Cliente | Mensagem no 501 | Identificar origem verificada; se parceiro, oferecer continuar como cliente, mudar ao 050 ou atendimento humano. |
| Identificação Parceiro | Mensagem no 050 | Validar vínculo; solicitar autenticação segura se necessário; menu só após confirmação. |
| Boas-vindas e menu | Identidade confirmada | Notificar uma vez por sessão válida, com retorno à conversa WhatsApp. |
| Pesquisa e pedido | Intenção de reserva | Usar catálogo real; cotação/identidade e resumo; confirmação explícita antes da reserva. |
| Novo pedido | Evento booking.pending | Actualizar pipeline, enviar solicitação ao parceiro pelo canal e e-mail autorizados; só um emissor. |
| Aprovação | Evento booking.approved | Actualizar ambos os pipelines; fila única de emissão Multicaixa; nunca gerar pelo prompt da IA. |
| Recusa/expiração | Evento booking.rejected ou booking.expired | Actualizar estados; informar cliente; sugerir alternativas sem cobrança. |
| Referência gerada | Evento payment.reference_created | Enviar resumo e dados de pagamento por WhatsApp; reutilizar identificador do evento. |
| Pagamento confirmado | Evento payment.paid validado | Actualizar pipeline, emitir confirmação e disponibilizar comprovativo uma única vez. |
| Lembrete | Prazo comercial configurado | Só se ainda pendente e permitido pelo template/consentimento; deduplicação por reserva e janela. |
| Atendimento humano | Pedido do utilizador ou falha | Atribuir fila/operador e suspender IA no diálogo enquanto o operador assume. |

**Nota:** nomes de eventos são proposta de contrato; alinhar com os nomes efectivos já implementados antes de configurar os gatilhos. Nenhuma automação pode duplicar uma notificação nativa. Validar gatilhos, condições, tags e responsáveis.

#### Pipeline Clientes

Novo contacto → Qualificado → Pedido de reserva → Aguarda confirmação do parceiro → Aprovado/aguarda pagamento → Pago/concluído. Recusada/expirada e cancelada são estados alternativos, sem emissão indevida de pagamento.

#### Pipeline Parceiros

Novo pedido → Aguarda decisão → Confirmado ou recusado → Acompanhamento.

- [ ] Associar o cartão ao booking_id, canal, papel, conta, ambiente e revisão persistente.
- [ ] Não criar novos cartões para replays; não aceitar revisão antiga nem sobrescrever decisões válidas com payload inconsistente.
- [ ] Sincronizar estados oficiais vindos da Mbanji; não inferir pagamento através de texto do cliente ou resposta da IA.
- [ ] Separar contactos e histórico por canal, mesmo quando o telefone é o mesmo.
- [ ] Sincronizar templates aprovados na Meta; revalidar estado, categoria, idioma, variáveis, janela de atendimento de 24 h, fallback operacional e consentimento; um template pendente não pode ser tratado como aprovado.
- [ ] Ensaiar fluxos com eventos sintéticos em modo sombra, verificar auditoria e activar uma regra de cada vez apenas quando o emissor concorrente tiver sido desligado.

**Gate:** cada evento de teste consta uma única vez na caixa de entrada e no histórico e é processado uma vez; a automação não repete mensagem nativa; o fluxo pode ser reexecutado sem efeitos duplicados; as falhas são recuperáveis e visíveis.

### P1.V — Visualizador interactivo Kiesse (novo módulo; fases 4–5)

**Estado:** **P1.V.0, P1.V.1 e P1.V.2 concluídos em modo estritamente só de leitura (19/12/2026, 20:36 WAT — secção 5.10)**, com `KIESSE_QUOTE_VIEWER_ENABLED=false` por omissão e carrossel nativo intacto. Por decisão de produto aprovada em 19/12 (20:28 WAT), o visualizador é exclusivamente informativo (sem botão de reserva e sem ícone/logo clicável do WhatsApp). Não substitui os gates P0 nem autoriza o cutover dos canais.

**Decisão de produto:** o WhatsApp permanece o canal principal. Um toque em «Ver opção» num cartão abre uma cotação da Mbanji, sem pedir novamente os dados da pesquisa nem enviar uma segunda mensagem só para fornecer o link. A interface será original, com identidade visual Mbanji/Kiesse, optimizada para telemóvel, sem copiar a interface ou os conteúdos da Passabot.

#### P1.V.0 — Baseline e descoberta

- [x] Observar a Passabot: botão CTA URL em cada cartão do carrossel; no WhatsApp Web o botão apresentou confirmação de abertura e abriu uma página de cotação Passhub com fotos, datas, quartos, tarifas, condições e regresso ao WhatsApp.
- [x] Confirmar a possibilidade de usar um botão URL por cartão em carrossel de mídia, em alternativa a botões de resposta; consultar contrato Meta/provider antes de implementar.
- [x] Baseline Mbanji (testes reportados em 19/12): seis categorias com cotações positivas e fotografias; confirmação de alojamento validada em transacção revertida (subtotal 240.000 Kz + taxas 300 Kz = 240.300 Kz); imagem no topo, botões de detalhes/fotos/reserva e galeria de seis imagens recebidos no piloto. Conversão de URLs em CTA/listas: 11/11 testes isolados, seis categorias, menu de quatro destinos aceite pela Meta. O clique real nesse menu ainda não foi validado. Sem pagamento real; funcionalidades nativas mantidas no piloto.
- [x] Reconciliar código nativo publicado com GitHub e CRM; inventariar flags, versão Meta, formato dos carrosséis e adapter de cada categoria. *(Inventário read-only concluído em 19/12/2026, 19:35–19:38 WAT — secção 5.9; limitação: a mbanji.ao não está sob Git, reconciliação por comparação de ficheiros.)*

#### P1.V.1 — Arquitectura e cotação segura

```mermaid
flowchart TD
  W["Kiesse Clientes · WhatsApp"] --> C["Carrossel · Ver opção (CTA URL)"]
  C --> V["Visualizador Mbanji · link opaco de cotação"]
  V --> M["API Mbanji · catálogo, disponibilidade, cálculo oficial"]
  V -->|"Pedido explícito e identidade verificada"| B["Reserva pendente de aprovação"]
  B --> P["Parceiro · confirmar ou recusar"]
  P -->|"Aprovado"| PAY["Multicaixa · referência única"]
  M --> O["Outbox · eventos idempotentes"]
  B --> O
  PAY --> O
  O --> CRM["CRM · histórico, pipelines e automações"]
  V -->|"Voltar à Kiesse"| W
```

- [x] Criar rota própria responsiva **/kiesse/cotacao/{token}** em `mbanji.ao`, estritamente só de leitura (sem rota `/reservar` nem duplicação de regras de negócio). *(Implementado e validado em 19/12, 20:36 WAT — secção 5.10.)*
- [x] Gerar token aleatório de 32 bytes (43 chars base64url, TTL 30 min), sem PII no endereço; guardar apenas `token_hash` (SHA-256) e `contact_hash` (HMAC-SHA256), com revogação e escopo estritamente de leitura. *(Implementado e validado em 19/12, 20:36 WAT — secção 5.10.)*
- [x] Guardar categoria, ID e revisão da oferta, parâmetros de pesquisa, canal e snapshot oficial de preço; revalidação via `POST /kiesse/cotacao/{token}/revalidar` (CSRF + rate limit) e páginas limpas `404`/`410` para tokens inválidos, revogados ou expirados. *(Implementado e validado em 19/12, 20:36 WAT — secção 5.10.)*
- [x] Aplicar HTTPS, `X-Robots-Tag: noindex, nofollow`, `Referrer-Policy: no-referrer`, `Cache-Control: no-store, private`, `X-Content-Type-Options: nosniff`, `robots.txt` (`Disallow: /kiesse/cotacao`), rate limit (`30/min` GET, `15/min` POST) e CSRF. *(Implementado e validado em 19/12, 20:36 WAT — secção 5.10.)*
- [x] Reutilizar os 6 adapters oficiais + `BookingCoreBridge::quote()` em modo só-leitura (subtotal + taxas = total oficial em AOA). *(Validado nas 6/6 categorias em 19/12, 20:36 WAT — secção 5.10.)*

#### P1.V.2 — Experiência visual e seis categorias

- [x] Cabeçalho com fotografia real do anúncio, galeria interactiva com fallback visual Mbanji para anúncios sem fotos, localização, características, comodidades e condições reais da BD. *(Implementado e validado em 19/12, 20:36 WAT — secção 5.10.)*
- [x] Apresentar datas/horas, ocupação/unidades/quarto/duração/sessão e detalhe oficial em AOA (subtotal + taxas = total oficial) sem botões de reserva nem logo clicável do WhatsApp. *(Implementado e validado em 19/12, 20:36 WAT — secção 5.10.)*
- [ ] Acções: «Ver fotos», «Pedir reserva» e «Voltar à Kiesse». *(Carrossel piloto ligado ao visualizador com CTA URL «Ver opção» por cartão e mensagem `cta_url` para oferta isolada, com fallback para a apresentação anterior e sem emitir os dois modelos em simultâneo — validado em isolamento em 20/12, 02:25 WAT, secção 5.13. Por decisão de produto de 19/12, a página é só de leitura: sem «Pedir reserva» nem logo WhatsApp.)* Não imprimir URLs; usar botões com destino validado. Não pedir a mesma informação já recolhida no WhatsApp. CTA URL directo por cartão; uma opção isolada usa uma mensagem com CTA URL; manter a apresentação anterior como fallback de configuração, sem emitir os dois modelos simultaneamente.
- [ ] Alojamentos: noites, capacidade, check-in/out, fotos, regras; hotéis: tipos de quarto, unidades, ocupação, condições e tarifas; tours: datas, duração, ponto de encontro e capacidade; eventos: sessão, data e bilhetes; barcos: duração, dia/hora, passageiros e condições; Rent-a-Car: datas, local, categoria e quantidade. Regras e campos devem corresponder ao catálogo real.
- [ ] Validar iOS/Android (navegador interno quando suportado), WhatsApp Web e desktop. A abertura dentro da aplicação depende do cliente/dispositivo; não prometer capacidade de forçar um webview.

#### P1.V.3 — Reserva, CRM e pagamentos

- [ ] «Pedir reserva» exige identidade válida, resumo final e confirmação explícita. Não criar reserva em GET, abertura de link, selecção de fotos ou mera visualização.
- [ ] Usar a mesma operação idempotente da Mbanji e o mesmo bloqueio anti-auto-reserva. Revalidar total, inventário/capacidade, preço, datas, proprietário e regras; qualquer divergência obriga a nova confirmação. Não aceitar valores provenientes do navegador.
- [ ] Criar um único pedido com número Mbanji e estado pendente; antes da autorização do parceiro não gerar referência. Recusa/expiração bloqueiam pagamento. Após aprovação, referência Multicaixa única pelo fluxo autorizado, sem pagamentos reais no ensaio.
- [ ] Enviar eventos `quote_viewed`, `quote_expired`, `booking_requested` (nomenclatura proposta) pelo outbox autenticado, com correlação `quote_id`, `booking_id`, canal e revision. Guardar no CRM histórico/actividades e actualizar pipelines por upsert, não criar cartões duplicados por visualização.
- [ ] Um único emissor WhatsApp durante toda a transição; CRM inicialmente em espelho. Nenhum envio automático pelo facto de abrir ou actualizar página. Notificações posteriores respeitam janela Meta, templates aprovados, opt-out, claim de evento e reconciliação de estado uncertain.

#### P1.V.4 — Testes, publicação e reversão

| Teste | Critério de aceitação |
|---|---|
| CTA de cada cartão | Abre directamente a cotação correcta; sem mensagem adicional duplicada; seis categorias e caso de oferta única | *(Payload e abertura `HTTP 200` validados em isolamento nas seis categorias, incluindo oferta única — secção 5.13; CTA real no dispositivo do piloto ainda por validar.)*
| Mídia | Fotografia real no topo, galeria e alternativa segura sem imagem; conteúdo correcto em mobile/Web |
| Link | Expiração, revogação, token adulterado, acesso cruzado e partilha não autenticada rejeitados quando exigem dados privados/escrita |
| Preço | Subtotal + taxas = total oficial em AOA; alteração do preço invalida confirmação anterior; sem dados inventados |
| Disponibilidade | Revalidada no servidor; datas bloqueadas/lotação indisponível não reserváveis |
| Acções | GET/refresh/back nunca cria reserva; duplo clique e replay do POST criam no máximo uma |
| Pagamento | Sem referência antes da aprovação; ensaio positivo exclusivamente em sandbox; bloqueio após recusa/expiração |
| CRM | Um evento lógico por transição; upsert de cartão, histórico correlacionado e ausência de duplicação de emissor |
| Segurança | Identidade, anti-auto-reserva, isolamento de conta, CSRF, rate limit e logs sanitizados |
| Reversão | Flag proposta `KIESSE_QUOTE_VIEWER_ENABLED` desligada restaura o carrossel anterior; links expirados têm fallback, sem afectar reservas ou canais | *(Validado em isolamento em 20/12, 02:25 WAT — secção 5.13: com a flag desligada o carrossel anterior é mantido, 0 tokens são emitidos e as ligações já emitidas respondem `410`; contactos fora da allowlist também mantêm a apresentação anterior.)*

- [ ] Publicar por PR, com revisão e testes; flag desligada por omissão, activar exclusivamente para o `<parceiro piloto autorizado>` após GO técnico e backup selectivo. Não activar novos números ou produção de pagamento.
- [ ] Validar CTA real, percurso de leitura e confirmação de teste revertida, seis categorias e regressão do canal Parceiros. Registar versões, evidências e limitações. Só expandir após aceitação, em lotes autorizados.
- [ ] Documentar métricas: abertura de cotação, conversão para pedido, erros/expiração, latência, duplicados e estado da aprovação. Não recolher dados sensíveis desnecessários.

**Gate P1.V:** todos os testes técnicos e piloto de visualização aprovados; nenhuma reserva ou referência criada por abertura; confirmação idempotente e pagamento protegido. Para a parte de escrita, exigir P0.2; para pagamentos, exigir P0.3 com sandbox. A transferência do emissor (P3) continua autónoma e condicionada aos seus gates.

### P2 — Jornada completa de reservas, pagamentos e notificações (fase 5)

**Parceiros (050):** identificação → link seguro → retorno WhatsApp → boas-vindas/menu → reservas pendentes/próximas, detalhes, anúncios, disponibilidade, preços, receitas e apoio humano. Mostrar resumo legível com número da reserva, alojamento, datas, hóspedes, total e estado; botões Confirmar / Recusar quando elegível. Operações financeiras ou alterações sensíveis requerem autorização explícita. Confirmar a funcionalidade existente de preço/calendário antes da migração.

**Clientes (501):** identificação → pesquisa de casas/hotéis/tours/experiências → proposta → pedido de reserva → aprovação do proprietário → referência Multicaixa → pagamento → confirmação final. Se o telefone pertencer a parceiro, oferecer canal 050 ou humano; se continuar no 501, tratá-lo como cliente e impedir reservas dos próprios anúncios. Ícone/contacto WhatsApp público aponta para o 501.

- [ ] Consolidar a API operacional de pesquisa, disponibilidade, criação de pedido, decisão, geração de pagamento, consulta de estado, cancelamento e sincronização de inventário. A API verifica propriedade, escopo, preço, estado e conflitos independentemente da IA.
- [ ] Aplicar aprovação obrigatória em todas as categorias (alojamentos, hotéis, tours e experiências) e origens (site e WhatsApp), inclusive chamadas directas à API. Disponibilidade pesquisável não é confirmação final do parceiro.
- [ ] Gerar o número único da reserva no pedido; enviar resumo WhatsApp com o número da reserva, datas, pessoas, total Kz e estado. Não confundir o número da reserva com a referência Multicaixa.
- [ ] Depois de decisão aprovada, gerar automaticamente uma única referência Multicaixa e enviar resumo + instruções por WhatsApp (referência do pagamento distinta da reserva). Recusa/expiração nunca gera cobrança e comunica alternativas.
- [ ] Enviar o pedido ao parceiro via WhatsApp e e-mail; mapear a decisão para o mesmo registo. O e-mail de autenticação é complementar ao WhatsApp.
- [ ] Testar expiração, indisponibilidade simultânea, recusa, pagamento duplicado, callback financeiro repetido, cancelamento, intervenção humana e falha de entrega; registar o resultado na Mbanji e no CRM.

**Gate:** ciclo ponta a ponta concluído para aprovado/pago e recusado/expirado, com uma única referência após aprovação, nenhuma cobrança antes da aprovação e notificações sem duplicados.

### P3 — Transferência controlada do emissor, consolidação e expansão (fases 3, 4, 6 e 7)

Executar primeiro Parceiros 050 para o piloto; só depois, mediante aceitação, Clientes 501.

1. Executar teste sombra comparando a saída proposta do CRM com o legado, sem enviar; confirmar a janela de migração e a autorização do responsável; guardar baseline.
2. Pausar novas respostas nativas no escopo exacto a migrar, sem eliminar a recepção, filas ou recibos. Drenar envios em curso ou assinalar uncertain.
3. Reconciliar última mensagem, estados da Meta, reservas, referências e eventos pendentes.
4. Configurar encaminhamento/receptor Meta para o CRM pelo mecanismo suportado, confirmando associação WABA/app e phone_number_id. Se os números partilharem infraestrutura, usar encaminhamento exclusivo e temporário do escopo migrado; não ligar emissores simultâneos.
5. Verificar assinatura, isolamento, webhook, media e dados da conversa sem enviar.
6. Activar emissor e agente CRM **só depois de provar que o emissor anterior ficou inactivo no escopo migrado**.
7. Testar uma conversa real controlada, autenticação, menu, pesquisa/decisão, estado de entrega e intervenção humana.
8. Transferir notificações de negócio pendentes com os IDs originais e verificar ausência de duplicados; não reprocessar enviados ou incertos cegamente.
9. Observar métricas, confirmar continuidade do canal independente, documentar GO/NO-GO.
10. Alargar o 050 por pequenos grupos de parceiros voluntários, após autorização expressa. Só após aceitação do 050, aplicar o mesmo procedimento ao 501, com regressão de pesquisa, reserva e pagamento e suporte humano.

Não modificar a ligação Meta dos dois números em simultâneo sem verificar o impacto. Preservar credenciais anteriores para reversão até aceitação.

**Consolidação e expansão (fases 6 e 7):**

- [ ] Reconciliar a caixa de entrada e histórico mínimo autorizado, IDs Meta, eventos de negócio e estados. Não importar códigos OTP, links privados ou credenciais.
- [ ] Validar dashboards de operação, permissões por função, retenção de dados e alertas (incluindo credenciais a expirar).
- [ ] Versionar o código do backend Mbanji (bc-cms) e do CRM nos repositórios correctos, com migrations, testes, instruções e exclusão de segredos.
- [ ] Criar manual de operador/supervisor, runbook e procedimentos de intervenção, falha de identidade, erro de pagamento e reversão.
- [ ] Formar operadores e executar simulação de atendimento humano.
- [ ] Documentar aceitação técnica e comercial.
- [ ] Encerrar a emissão legada apenas quando existir substituição comprovada; recolher métricas e decidir cada expansão. Não abrir globalmente antes dos gates.

---

## 7. Jornada e apresentação das mensagens

### Clientes

- Entrada no 501, identificação do papel e pesquisa.
- Se o número pertence a parceiro: explicar que no 501 será tratado como cliente; oferecer continuar, mudar à Kiesse Parceiros ([WhatsApp 050](https://wa.me/244931795050)) ou atendimento humano. Não permitir reserva dos seus próprios anúncios.
- Mostrar apenas ofertas, datas, disponibilidade indicativa e preços devolvidos pelas ferramentas.
- Antes do pedido: apresentar cotação e pedir confirmação explícita.
- Após criação: enviar número da reserva devolvido pelo backend, serviço, datas, hóspedes/pessoas, total Kz e estado pendente. Não pedir pagamento.

**Modelo ilustrativo — dados dinâmicos obrigatórios, não mensagem real:**

```text
✅ Pedido de reserva recebido

Reserva: #[número do sistema]
🏡 [Serviço]
📅 [Datas]
👥 [Pessoas]
💰 Total: [valor] Kz

Estado: ⏳ Aguarda confirmação do parceiro

Ainda não efectue o pagamento.
Assim que a disponibilidade for confirmada,
enviamos a referência Multicaixa pelo WhatsApp.
```

Após aprovação e geração autorizada pelo backend:

```text
✅ Disponibilidade confirmada

Reserva: #[número do sistema]
🏡 [Serviço]
📅 [Datas]
💰 Total: [valor] Kz

Pagamento Multicaixa
Entidade: [entidade real]
Referência: [referência real]
Montante: [valor] Kz
Válida até: [prazo real]

A confirmação final será enviada após o pagamento
validado pelo sistema.
```

O pedido iniciado no website deve seguir os mesmos estados e utilizar o 501 para resumo, referência e acompanhamento, quando a identificação, autorização e regras de mensagem o permitirem. O ícone WhatsApp do site aponta para https://wa.me/244976098501.

### Parceiros

Após autenticação verificada, uma única mensagem de boas-vindas e menu. Dar preferência a lista/botões interactivos Meta quando suportados; disponibilizar alternativa textual.

```text
✅ Identidade confirmada, [primeiro nome].

Bem-vindo à Kiesse Parceiros.
Como posso ajudar?

1. Reservas pendentes
2. Confirmar ou recusar reservas
3. Meus anúncios
4. Disponibilidade e preços
5. Receitas
6. Atendimento humano
```

Para cada reserva: número real, serviço, datas, pessoas, total Kz, estado de aprovação e pagamento em linhas distintas. Botões **Confirmar** / **Recusar** só para reservas elegíveis, com confirmação explícita e autorização no servidor. Não partilhar contactos de clientes sem autorização.

## 8. Critérios de aceitação e matriz de testes

| Cenário | Resultado obrigatório |
|---|---|
| Webhook válido/inválido/replay/reentrega concorrente (mesmo webhook entregue 3 vezes, worker reiniciado) | Aceite uma vez; rejeição segura ou duplicate; uma entrada lógica e no máximo um envio; sem efeitos suplementares. |
| Mesmo contacto / eventos simultâneos no 501 e 050 | Encaminhamento para o perfil correcto; sessões e conversas separadas, permissões independentes. |
| Sessão expirada, parceiro sem autenticação, telefone não autorizado ou reserva de terceiros | Bloqueio sem exposição de dados. |
| Link/código repetido ou expirado | Inválido; nunca no histórico da IA. Link confirmado duas vezes gera uma sessão válida e uma mensagem de boas-vindas, sem repetição. |
| Criação sem preço válido, sem confirmação ou anterior ao inventário | Rejeitada sem criar reserva. |
| Reserva própria | Bloqueada pelo servidor; alternativas permitidas. |
| Criação válida pelo website e pelo WhatsApp | Número único, pedido pendente, sem referência. |
| Concorrência/duplo clique/crash/timeout | Uma única reserva ou estado uncertain para reconciliação, nunca repetição cega. |
| Decisão Confirmar/Recusar, duas vezes ou em concorrência | Só parceiro titular; uma decisão efectiva e atómica; replay sem efeito, resultado idempotente e auditado. |
| Datas bloqueadas, ocupadas, capacidade insuficiente | Disponibilidade revalidada pelo backend. |
| Pagamento antes de autorização, recusa ou expiração | Bloqueado em todos os caminhos, incluindo a API. |
| Aprovação positiva em sandbox; aprovação ou callback repetido | Uma referência válida e uma notificação, sem cobrança real; pagamento conciliado. |
| Callback inválido, repetido, valor divergente | Nenhum pagamento indevido; apenas confirmação legítima. |
| Template pendente, janela encerrada ou opt-out | Sem envio indevido; fallback autorizado. |
| Falha Meta/CRM/ProxyPay | Operação preservada; falha visível; estados incertos reconciliados, sem reenvio cego. |
| Operador assume diálogo | IA e automações deixam de responder enquanto atribuído. |
| Cartões do pipeline / replay de evento | Um cartão por reserva, papel e ambiente; estado actual correcto. |
| Rollback 050/501 | Continuidade sem duplo emissor, perda de dados ou referência órfã; legado reactivado apenas após confirmação de que o CRM parou de emitir; histórico preservado. |

### Critério de aceitação permanente — CONFIGURAÇÃO PRIMEIRO (definido pela gestão a 20/12/2026, 14:50 WAT)

Aplica-se a todos os trabalhos Mbanji/CRM, sem excepção:

1. **Inventário prévio:** antes de desenvolver, inventariar as funcionalidades e parâmetros existentes nos painéis da aplicação, por agente/canal (Clientes 501, Parceiros 050) e por workspace.
2. **Configurar antes de programar:** utilizar os parâmetros existentes por configuração na própria aplicação sempre que satisfaçam a necessidade.
3. **Desenvolver só lacunas:** escrever código apenas para lacunas que não possam ser resolvidas por configuração, evitando hardcoding de números, regras e destinos e evitando duplicar funcionalidades existentes.
4. **Parâmetros editáveis nas novas funcionalidades:** disponibilizar no painel parâmetros editáveis apropriados, com validação, permissões e auditoria.
5. **Registo obrigatório por tarefa:** documentar o que foi configurado, onde, e o que exigiu desenvolvimento, com a respectiva justificação.

Este critério é verificado em cada entrega, juntamente com a manutenção de P3 desactivado e testes restritos ao piloto.

### Registo de cada teste

Guardar data WAT, ambiente, versão/commit, cenário, identificador sanitizado da reserva/evento, resultado esperado/observado, estado antes/depois, mensagens/reservas/pagamentos criados, evidência de auditoria e responsável pela aprovação. Nunca guardar credenciais nem dados de identificação desnecessários.

## 9. Operação e monitorização

| Indicador | Objectivo inicial / alerta proposto |
|---|---|
| Mensagens duplicadas | Zero nos testes; investigar imediatamente qualquer duplicação observada. |
| Pagamento antecipado | Zero; incidente crítico. |
| Acesso cruzado entre contas/canais | Zero; incidente crítico. |
| Eventos de pipeline sem confirmação | Monitorizar backlog e idade; alerta acima de 5 minutos. |
| Latência de espelhamento | Objectivo de até 60 segundos em condições normais, sujeito a medição. |
| Envios incertos | Sem repetição automática; reconciliação manual/auditada. |
| Entrega e leitura Meta | Monitorizar por canal e tipo de mensagem. |
| Aprovação e pagamento | Tempo até decisão, referências válidas, taxa de pagamento e expiração. |
| Saúde técnica | HTTP/API, fila, falhas de assinatura, token próximo da expiração. |

Definir responsáveis e limites definitivos antes do cutover; correlacionar event_id, booking_id e provider_message_id sem expor segredos.

## 10. Publicação, reversão, segurança e governação

### Publicação

- [ ] Alterações em ramo independente, PR e revisão; sem segredos.
- [ ] Testes unitários, integração, concorrência, migrations, TypeScript/ESLint/build; suites de regressão do backend.
- [ ] Backup selectivo e versão identificada antes da mudança.
- [ ] Publicar código com flags desactivadas por omissão; testar health e segurança.
- [ ] Activar apenas funcionalidades/escopos autorizados do piloto; verificar comportamento e auditoria.
- [ ] Registar versão, deploy, migrations, configuração não secreta, evidências, limites e GO/NO-GO.
- [ ] Não desligar a operação existente até aceitar a transferência exclusiva do emissor.

### Reversão

Gatilhos: envio duplicado ou pelo número errado, acesso indevido, pagamento sem aprovação, falhas de autorização, perda do histórico ou de mensagens, falhas persistentes ou degradação significativa.

1. Suspender imediatamente a nova funcionalidade/emissor e as automações do canal afectado, preservando a recepção e registos.
2. Desactivar a funcionalidade de escrita no CRM e no backend pelas flags respectivas; preservar consultas seguras se apropriado. Identificar eventos enviados, consumidos e uncertain; suspender reenvios automáticos. Não apagar dados históricos, decisões ou referências financeiras.
3. Confirmar que o novo emissor está efectivamente parado antes de restaurar o antigo, apenas para o escopo revertido. Reconciliar filas.
4. Reconciliar recibos, referências, decisões, reservas e pagamentos. Nunca criar nova referência sem verificar a anterior; não reenviar sem verificação.
5. Repor código/configuração selectivos previamente guardados quando necessário (versão anterior do CRM comprovada, por exemplo `f051f7ea` para regresso à simulação, e backups específicos da Mbanji, após verificação de compatibilidade); não restaurar integralmente uma base de dados que contém novas transacções.
6. Verificar saúde, canal independente, autenticação, reservas, referência e caixa de entrada.
7. Documentar incidente, impacto, timestamp, versões, eventos sanitizados, correcção e decisão para nova tentativa; obter aprovação antes de voltar a activar.

Flag `KIESSE_CRM_CLIENT_BOOKING_ENABLED`: desactivar o caminho de escrita do piloto nos componentes afectados se for necessário interromper a integração Clientes. Verificar nomes e local de configuração efectivos antes da intervenção; não alterar outras flags ou credenciais indiscriminadamente.

### Segurança e governação

Nunca versionar tokens, códigos de login, números pessoais do piloto, dados de hóspedes ou clientes, chaves privadas ou referências de pagamento reais. Manter allowlists e segredos em configuração segura. Este repositório é público e o conteúdo publicado deve estar sempre sanitizado.

## 11. Decisão recomendada e próxima intervenção

**Objectivo:** concluir a validação transaccional em piloto (P0), sem interromper o atendimento actual.

A PR #13 está integrada e publicada em `crm.mbanji.ao`, activa apenas para o piloto, com o envio WhatsApp pelo CRM desactivado. O CRM continua em modo de teste para os dois agentes e ainda não é emissor de nenhum canal. A próxima intervenção é fechar o P0:

1. Reabrir o painel CRM no workspace Mbanji e confirmar versão, agentes, estado das flags, permissões e sessão do piloto.
2. Preparar cenário de reserva de teste com cliente e parceiro distintos e montante positivo, em ambiente isolado.
3. Validar os botões de criação, confirmação e recusa; replays e concorrência.
4. ~~Configurar ProxyPay Sandbox dedicado quando a credencial estiver disponível.~~ *(Concluído em 19/12, 14:55 WAT — entidade temporária `30037` validada em isolamento total, secção 5.5.)*
5. Validar referência única após aprovação, callback e sincronização efectiva nos pipelines Clientes e Parceiros.
6. Actualizar a PR #9 com evidências, ~~consolidar os fluxos nativos em rascunho (P1)~~ *(configuração P1 em rascunho concluída em 19/12, 15:18 WAT — secção 5.8)* e definir a janela autorizada de cutover 050.
7. ~~Iniciar P1.V.0–P1.V.2 (visualizador read-only)~~ *(concluído e validado em isolamento em 19/12, 20:36 WAT com `KIESSE_QUOTE_VIEWER_ENABLED=false`, em modo estritamente só de leitura sem botão de reserva nem logo WhatsApp — secção 5.10)*; avançar para unificação do `CrmClientBookingService` (incluindo Rent-a-Car + cotação oficial), suporte a `quote_event` no receptor do CRM e notificação WhatsApp nas reservas do site `mbanji.ao`. *(três frentes concluídas em isolamento em 20/12, 01:47 WAT — secção 5.11; `quote_event` v1 publicado no CRM e bandeiras P1.V activadas só para o piloto autorizado em 20/12, 01:50 WAT — secção 5.12; carrossel piloto ligado ao visualizador com CTA URL «Ver opção» e guarda de allowlist em 20/12, 02:25 WAT — secção 5.13)*; próximo passo: teste interactivo real no WhatsApp do piloto.
8. Só depois considerar a migração do 501 e expansão para todos os parceiros.

Em paralelo, completar as configurações nativas e a reconciliação de eventos sem envio (P1). Manter o 501, o 050 e a operação actual até que os critérios sejam cumpridos.

Não avançar para emissão real por ausência de sandbox, não tratar os testes de 0 Kz como validação financeira e não declarar o CRM como emissor central antes da transferência operacional.

**Natureza desta revisão:** apenas documentação; não altera aplicações, dados, credenciais, mensagens, webhooks ou comportamento de produção. Os resultados registados na secção 5 referem-se às intervenções descritas, executadas apenas sobre reservas internas de teste e verificações de leitura/segurança.

## 12. Fontes e controlo de alterações

- [Repositório CRM WACRM](https://github.com/hjmiguel/wacrm).
- [PR #9 — Plano director e ponto de situação](https://github.com/hjmiguel/wacrm/pull/9), rascunho com evidências detalhadas de 19/12/2026 (commit anterior `0779416e`).
- [PR #8 — Decisões efectivas Parceiros](https://github.com/hjmiguel/wacrm/pull/8).
- [PR #12 — Webhook e sincronização](https://github.com/hjmiguel/wacrm/pull/12).
- [PR #13 — API e painel Kiesse Clientes](https://github.com/hjmiguel/wacrm/pull/13).
- Plano de execução restante revisto de 19/12/2026, plano detalhado de arquitectura de 18/12/2026 e auditoria de Fase 0.
- Observação funcional directa da Passabot em 19/12/2026 (WhatsApp Web e cotação Passhub; sem reserva ou pagamento).
- [Documentação de carrossel de mídia — 360dialog](https://docs.360dialog.com/docs/messaging/message-types/interactive/media-carousel): contrato de referência para CTA URL; conferir a versão Meta antes da implementação.

**Controlo de alterações (19/12/2026):**

- Revisão P1.V.1/P1.V.2 (19/12, 20:36 WAT): acrescentada a secção 5.10 com as decisões de produto aprovadas pela gestão (visualizador estritamente só de leitura sem botão de reserva nem logo/ícone clicável do WhatsApp; reservas no site exigindo acesso e notificando no WhatsApp que aguardam confirmação do proprietário), a implementação publicada na `mbanji.ao` com `KIESSE_QUOTE_VIEWER_ENABLED=false`, o backup selectivo e os resultados da validação isolada nas 6 categorias com limpeza final da BD.

- Revisão P1 (commit [e63f9c1f](https://github.com/hjmiguel/wacrm/commit/e63f9c1f96fdcf51a3fad62435bd120f74cfb95b)): registo da configuração P1 em rascunho (secção 5.8).
- Revisão P1.V.0/P1.V.1: acrescentada a secção 5.9 com o inventário read-only (código, versão Meta v26.0, flags não secretas, apresentação actual, seis adapters, outbox/receptor CRM e contrato Meta de carrossel com CTA URL) e o desenho técnico proposto de P1.V.1 (tabela, rotas, segurança, bandeira, mapeamento e eventos). Sem desenvolvimento, publicação ou alteração de produção.
- Revisão P1.V: acrescentado o módulo **P1.V — Visualizador interactivo Kiesse** (P1.V.0 a P1.V.4) com visualizador, seis categorias, segurança, eventos, testes, publicação por bandeira e reversão, e actualizada a tabela de estado da secção 6. Trata-se de análise e plano, não de desenvolvimento nem publicação do visualizador. As evidências já concluídas (P0.1, P0.2 técnico, P0.3 em sandbox e P1 em rascunho) foram integralmente preservadas.

- Revisão P1.V.3 (20/12/2026): concluídas e validadas em isolamento na `mbanji.ao` as 3 frentes aprovadas (unificação do `CrmClientBookingService` com Rent-a-Car e preço oficial `BookingCoreBridge::quote`; emissão de `quote_event` v1 no outbox alinhada com `kiesse/quote-event-mirror`; auditoria do checkout autenticado e aviso WhatsApp pós-reserva web atrás de bandeira), com 24/24 testes aprovados em transacção revertida, `php -l` 10/10, todas as bandeiras em `false` por omissão e base no baseline (secção 5.11).

- Revisão 5.12 (20/12/2026, 01:55 WAT): registada a publicação do `quote_event` v1 no CRM ([PR #16](https://github.com/hjmiguel/wacrm/pull/16), squash-merge em `main` [`7c894ca5`](https://github.com/hjmiguel/wacrm/commit/7c894ca51d5b80e612d55860d2f667488d020b4c), deploy Hostinger `01a290eb-f777-7ec8-9a2e-2e5f952f36db` concluído), a aplicação da migration `079_kiesse_quote_events.sql` no Supabase, a activação das três bandeiras P1.V na `mbanji.ao` exclusivamente para o piloto autorizado (`<parceiro piloto autorizado>`) com backup `.env.bak-20261220-p1v-pilot`, a validação em vivo do receptor (`401` sem assinatura/assinatura inválida, `200` assinado, replay idempotente, linha de teste removida) e a limitação de que a allowlist do visualizador ainda não é verificada pelo código *(resolvida em 20/12, 02:25 WAT — secção 5.13)*.
- Revisão 5.13 (20/12/2026, 02:25 WAT): registada a ligação do carrossel piloto da Kiesse ao visualizador só de leitura na `mbanji.ao` (CTA URL «Ver opção» em carrossel de 2–6 cartões e em mensagem `cta_url` isolada), a guarda `isEnabledForPhone` (bandeira + allowlist, allowlist vazia nega todos) aplicada por `issueForViewer()`, a reversão imediata (`410` nas ligações emitidas com a flag desligada), backups `.bak-20261220-carousel`, validação isolada 35/35 com Meta simulada, base no baseline e zero mensagens reais (secção 5.13).
- Revisão 5.14 (20/12/2026, 03:30 WAT): registados o emissor de reservas `mbanji.ao → CRM` (`KiesseBookingSyncService`, `SyncKiesseBookingToCrm`, hooks em `ModuleProvider` e `AvailabilityApprovalWorkflow`, backups `.bak-20261220-sync`, `KIESSE_BOOKING_SYNC_ENABLED=false`, 23/23 testes isolados em transacção revertida com `Http::fake()`) e a implementação do gatilho `deal_stage_changed` no CRM na branch `kiesse/automation-stage-triggers` (`135e6250`, `tsc`/ESLint 0 erros, 2100/2100 Vitest, build Next 61/61, PR pendente de submissão), mantendo todas as automações inactivas e `mbanji.ao`/`crm.mbanji.ao` em `HTTP 200` (secção 5.14).
- [PR #16 — quote_event v1 no espelho nativo](https://github.com/hjmiguel/wacrm/pull/16).

- Revisão 5.15 (20/12/2026, 03:50 WAT): registada a conclusão do desenvolvimento técnico restante do plano — CRM publicado em `main` (`e8b334b0`, 2.107/2.107 testes Vitest, build 62/62 páginas) com `deal_stage_changed`, migração Supabase `080` (38 templates Clientes + 1 Parceiros + colunas de handoff), pausa automática de IA em handoff humano, painel de métricas `quote_event`, 5 automações Kiesse alinhadas (inactivas), templates Meta pendentes e manual de operação/cutover/rollback; na `mbanji.ao`, endpoint HMAC `/api/kiesse/handoff` + guardas Clientes/Parceiros (16/16 testes isolados), activação piloto de `KIESSE_BOOKING_SYNC_ENABLED=true` e versionamento Git local seguro de `bc-cms` (`6595e31`, 116 ficheiros, 0 sensíveis) (secção 5.15).
- Revisão 5.16 (20/12/2026, 09:50 WAT): registadas a validação CI/CD e migrations (runs verdes em `main` `e8b334b0` e PR #17 `555361e8`, migrations Supabase até `080`), o backup lógico recuperável do Supabase (`168,3 KiB`, `45` tabelas, `gzip -t` OK, SHA-256 verificado), a confirmação da publicação controlada na Hostinger (`01a29155-7f52-781c-81cb-9a9e7ad34325`), o alinhamento e validação HMAC dos segredos de sincronização (`KIESSE_BOOKING_SYNC_SECRET` e `KIESSE_HANDOFF_SYNC_*`), a correcção da divergência no número de hóspedes em `bc-cms` (`KiesseGuestNormalizer`, commit local `2448914`, 10/10 unitários + teste integrado em transacção revertida), a confirmação de P3 desactivado (`whatsapp_config = 0`, 8/8 automações inactivas, ProxyPay `11367` intacto) e o estado actualizado do checklist de aceitação (`6/13` concluídos, `7/13` aguardando ensaio interactivo piloto e aprovação Meta) (secção 5.16).

- Revisão 5.17 (20/12/2026, 13:45 WAT): PR #17 (`555361e8`) integrada em `main` (`f9a6f234`, reversão `e8b334b0`), migração `081` aplicada em live, deploy Hostinger `01a29370-47f4-75b2-acef-c8d3ebc84270` confirmado com Node.js reiniciado e `KIESSE_HANDOFF_PILOT_PHONE` activo; corrigido `KIESSE_BOOKING_SYNC_TEST_MODE=true` na `mbanji.ao`; validados em live no piloto aprovação, recusa, handoff isolado por canal, devolução à IA e ausência de duplicações (limpeza total); registado bloqueio pontual da sandbox Multicaixa `30037` por falta de `g_proxypay_sandbox_api_key` (produção `11367` intacta); confirmados **4/4** templates `UTILITY` `APPROVED` na Meta e espelhados na Supabase sem activar automações; backup Supabase preservado e P3 desactivado (secção 5.17).

- Revisão 5.18 (20/12/2026, 14:20 WAT): registados os resultados interactivos PASS do piloto (14:06–14:10 WAT: baseline `050`/`501`, pausa exclusiva `501`, isolamento `050`, retoma `501`, sem duplicados nestes fluxos), a auditoria de logs/BD à anomalia do Inbox confirmando `0` alterações de handoff ou envios fora do piloto, e a preparação isolada de 2 reservas sintéticas pendentes de decisão a `0 Kz` (`#1000127` para aprovar e `#1000128` para recusar, `object_id=133` `draft`, `customer_id=180 != vendor_id=7`, `0` mensagens enviadas); mantidos bloqueio sandbox ProxyPay `30037` (sem chave) e P3/automações desactivados (secção 5.18).

- Revisão 5.20 (20/12/2026, 15:00 WAT): registado «CONFIGURAÇÃO PRIMEIRO» como critério de aceitação permanente (secção 8) e acrescentada a secção 5.20 com o inventário dos painéis mbanji.ao e CRM, a confirmação de que o destino 504 ainda não é configurável na interface (chave sem campo visível, sem validação nem auditoria, partilhada com alertas de comprovativos), o alinhamento do serviço para ler o parâmetro do painel antes do .env sem número hardcoded, os testes 27/27 PASS e a integridade preservada, com a notificação 504 desligada.

- Revisão 5.21 (20/12/2026, 15:30 WAT): auditoria read-only dos testes interactivos de #1000127/#1000128 — PASS no canal Parceiros 050 e nos pipelines CRM (4 negócios, 0 duplicações); notificação ao cliente no canal Clientes 501 classificada como NÃO PASS, ausência explicada por lacuna funcional (aviso ao cliente só por e-mail; envio WhatsApp de aprovação só para reservas de origem WhatsApp e com total > 0; recusa sem caminho WhatsApp ao cliente); 0 pagamentos e 0 referências ProxyPay/Multicaixa; P3 desactivado, 0/8 automações, notificação 504 desligada; proposta do campo dedicado 504 na UI pendente de aprovação.

- Revisão 5.23 (20/12/2026, 15:50 WAT): registada a causa da falha do link de confirmação no Parceiros 050 às 15:37 WAT (limite diário de 5 envios atingido; reinicia a 21/12/2026 às 00:00 WAT), o método oficial de autenticação, a prova de isolamento da allowlist piloto (12/12 PASS), a activação temporária das flags 504 apenas para o piloto, o estado da janela Meta 24h do 504 e do template UTILITY, e a integridade das fixtures #1000129/#1000130.

- Revisão 5.24 (20/12/2026, 16:05 WAT): confirmada a janela Meta 24h aberta do comercial 504 no Clientes 501 (inbound 16:01:15 WAT, expira 21/12/2026 às 16:01:15 WAT); submissão do template UTILITY `kiesse_commercial_handoff_alert` rejeitada pela Meta (variável no fim do corpo), campo de template mantido vazio; flags piloto e integridade verificadas; instruções de encerramento do ensaio registadas.

**Instrução de manutenção:** actualizar este plano após cada intervenção, versão, alteração, correcção, publicação ou validação, anexando evidência sanitizada, estado dos gates, PR/commit, publicação, alterações de configuração não secretas, resultados e tarefas restantes. Distinguir resultado de teste simulado, teste integrado e tráfego real. Submeter a actualização pela PR de documentação; não incluir dados ou credenciais privadas.

### 5.19 Implementação da notificação única de encaminhamento comercial (canal comercial 504) — 20/12/2026 (WAT)

- **Branch separada no CRM (`hjmiguel/wacrm`):** `kiesse/commercial-handoff-notify` (commit `d9a3caf9`, baseada em `main` `f9a6f234`) — **sem merge em `main` e sem deploy em produção** antes de revisão e aprovação explícita.
- **Alterações no CRM (`wacrm`, 8 ficheiros):**
  - `src/lib/kiesse/commercial-handoff.ts` + `commercial-handoff.test.ts`: resumo minimizado estrito com exactamente 5 campos (canal de origem `Clientes 501` / `Parceiros 050`, motivo, pedido/contexto com referência da reserva quando aplicável, última questão em aberto e ligação autenticada `https://crm.mbanji.ao/inbox?c=<uuid>`); redacção defensiva de OTPs/PINs, passwords/tokens/JWTs, IBANs, cartões, referências Multicaixa, NIF/BI e URLs arbitrários; mensagem ao cliente/parceiro com contacto comercial oficial sem obrigar a repetir o pedido.
  - `supabase/migrations/082_kiesse_commercial_handoff_audit.sql` *(preparada na branch, ainda não aplicada em produção)*: tabela aditiva `public.kiesse_commercial_handoff_events` com chave única `operation_id` e RPC idempotente `record_kiesse_commercial_handoff` que pausa apenas o canal de origem em `kiesse_channel_handoffs` sem activar envio no CRM.
  - `src/lib/kiesse/native-mirror.ts` & `src/app/api/kiesse/mirror/route.ts` (+ testes): suporte HMAC para `event_type: 'commercial_handoff'` com dedupe por `operation_id` e retorno de `inbox_url` autenticado, mantendo zero envios outbound no CRM.
  - `src/app/(dashboard)/inbox/page.tsx`: suporte a deep-link `?c=<id>` e `?conversation=<id>` com hidratação automática quando a conversa não está na primeira página.
- **Alterações na `mbanji.ao` (`bc-cms`, commit local `2f3e866`, atrás de flag desligada por omissão):**
  - Backups criados com sufixo `.bak-20261220-handoff504` (`.env`, `AgentTools.php`, `AgentService.php`, `KiessePartnerTools.php`, `KiessePartnerAgentService.php`).
  - `config/kiesse_commercial_handoff.php`: `KIESSE_COMMERCIAL_HANDOFF_NOTIFY_ENABLED=false` (desactivado por omissão), allowlist restrita ao piloto, alvo comercial oficial e verificação obrigatória de janela Meta 24h ou template `UTILITY` aprovado.
  - Tabela MySQL aditiva `kiesse_commercial_handoff_notifications` (`operation_id UNIQUE`) e serviço `KiesseCommercialHandoffService.php` ligados aos dois canais (`Clientes 501` e `Parceiros 050`).
- **Resultados de testes:**
  - **CRM (`wacrm`):** `npx tsc --noEmit` PASS (0 erros), `npm run lint` PASS (0 erros), `npm test` PASS (`194/194` ficheiros, `2.118/2.118` testes), `npm run build` PASS (Next.js 16.4.6).
  - **`mbanji.ao` (isolados em transacção revertida + `Http::fake()`):** `php -l` PASS (`6/6` ficheiros); `18/18` asserções PASS (resumo de 5 campos, redacção de dados sensíveis, isolamento de pausa por canal, dedupe por `operation_id`, supressão durante pausa activa, retoma + novo ID, bloqueio por flag OFF, bloqueio por allowlist piloto, bloqueio por janela Meta fechada, e mensagem ao cliente sem repetição).
  - **Envio controlado ao número comercial 504 (regras Meta):** verificado em tempo real que o número comercial 504 está **fora da janela de 24h** iniciada pelo utilizador no canal 501 e não existe ainda um template `UTILITY` específico aprovado para alertas de encaminhamento comercial; por conformidade estrita com as regras Meta, **não foi forçado envio de texto livre fora de janela** (`meta_window_closed`, 0 violações). Para desbloquear envio 24/7 em produção: submeter/aprovar template `UTILITY` dedicado (`kiesse_commercial_handoff_alert`, `pt_PT`) ou abrir janela 24h pelo 504 para o ensaio piloto único.
- **Estratégia de rollback (<2 min):**
  - **CRM:** não publicado em produção (`main` intacto em `f9a6f234`); basta não fazer merge ou apagar a branch `kiesse/commercial-handoff-notify`.
  - **`mbanji.ao`:** desactivação imediata via `KIESSE_COMMERCIAL_HANDOFF_NOTIFY_ENABLED=false` (já desligado por omissão); rollback total de ficheiros via cópia dos backups `.bak-20261220-handoff504` ou `git revert 2f3e866`.
- **Integridade preservada:** registos sintéticos de teste `#1000127` (`approval_id=41`) e `#1000128` (`approval_id=42`) intactos e `pending`; `P3` DESACTIVADO; `0/8` automações activas; `mbanji.ao` único emissor Meta; ProxyPay produção intacto; backup Supabase preservado; health checks `HTTP 200`.

### 5.20 CONFIGURAÇÃO PRIMEIRO aplicada ao encaminhamento comercial 504 — 20/12/2026 (15:00 WAT)

**Âmbito:** inventário read-only dos painéis mbanji.ao e crm.mbanji.ao (antes de qualquer edição), alinhamento do destino comercial 504 com o parâmetro do painel, e registo do critério permanente «CONFIGURAÇÃO PRIMEIRO» na secção 8. A notificação comercial 504 continua **desligada**.

#### Inventário do painel mbanji.ao (módulo WhatsApp/Kiesse)

- **Ecrã:** Admin → Settings → Whatsapp Settings (rota admin/module/core/settings/index/whatsapp, vista modules/Whatsapp/Views/admin/settings/whatsapp.blade.php, chaves em modules/Whatsapp/SettingClass.php). Parâmetros existentes (globais, sem separação por canal/agente): credenciais Meta (token, phone number id, app secret, verify token) e ambiente WHATSAPP_MODE (só leitura); Instagram (kiesse_instagram_enabled, kiesse_instagram_handoff_template); modelo IA (provider/modelo principal e de fallback, system prompt com arquivo de versões em kiesse_prompt_versions, preços por milhão de tokens); voz/TTS (activação, voz OpenAI, provider TTS, ElevenLabs); templates aprovados (OTP, follow-up, boas-vindas) e kiesse_welcome_enabled; STT; visão (kiesse_vision_enabled, modelo); konekta_whatsapp (número do botão wa.me).
- **whatsapp_handoff_number:** está na lista de chaves gravadas do SettingClass (linha 50), mas **não existe campo de input na vista** (0 ocorrências). O valor actual em core_settings está **vazio** (última actualização 23/10/2026).
- **Risco de gravação:** SettingsController@store grava todas as chaves do grupo e usa vazio quando a chave não vem no pedido; por isso, guardar a página «Whatsapp Settings» reescreve whatsapp_handoff_number com vazio.
- **Consumo em produção:** whatsapp_handoff_number é lido hoje pelo alerta de imagens/comprovativos para revisão (PaymentProofNotifier, template kiesse_handoff_alert, com fallback por email) e pelo comando whatsapp:retry-proof-alerts. Alterar o valor teria efeito imediato nesses alertas.
- **Permissões e auditoria:** acesso protegido pela permissão setting_update; não existe validação de formato do número nem registo de auditoria das alterações de settings (o hook AFTER_SETTING_SAVED só actualiza o estilo activo).
- **Por canal (Clientes 501 / Parceiros 050):** os parâmetros por canal (phone number id do 050, WABA, piloto Parceiros, templates Parceiros, flags do agente) estão em .env/config/kiesse_channels.php, fora do painel. Os parâmetros da notificação comercial 504 (KIESSE_COMMERCIAL_HANDOFF_NOTIFY_ENABLED, destino, allowlist piloto, template) também estão apenas em .env/config/kiesse_commercial_handoff.php.
- **Hardcoding pré-existente:** a ferramenta Parceiros contactar_equipa_mbanji devolve o número comercial escrito directamente no código (KiessePartnerTools).

#### Inventário do painel crm.mbanji.ao (branch kiesse/commercial-handoff-notify, d9a3caf9)

- **Settings** (/settings): Overview, Profile, Security, Appearance, WhatsApp (phone number id, WABA id, tokens, webhook), Templates, Quick replies, Inbox (tempo de resposta), Fields & tags, Deals & currency, Team members, API keys.
- **Agents** (/agents): configuração IA por conta (ai_configs: provider, modelo, prompt, auto-reply, handoff_agent_id = membro da equipa para onde transferir, escrita só por admin+); perfis Kiesse clientes e parceiros em modo teste (kiesse_agent_profiles), onde só as instruções são editáveis por admin (conta, identidade, telefone e modo são imutáveis).
- **Nenhum parâmetro de destino comercial/telefone de encaminhamento** existe no painel do CRM, nem por workspace nem por canal.
- **Hardcoding no CRM:** src/lib/kiesse/commercial-handoff.ts define DEFAULT_COMMERCIAL_HANDOFF_PHONE/DEFAULT_COMMERCIAL_HANDOFF_DISPLAY com o número 504 (usado como valor por omissão na mensagem ao cliente); src/lib/kiesse/native-mirror.ts usa esse default quando o evento não traz target_phone; a migração 082 (não aplicada) usa coalesce(p_target_phone, número 504). O CRM apenas regista o evento e não envia mensagens; o destino efectivo é decidido na mbanji.ao.

#### O destino 504 é configurável na interface?

- **Não, hoje não é configurável na interface.** Na mbanji.ao a chave whatsapp_handoff_number existe mas não tem campo visível, não tem validação, não tem auditoria e é partilhada com os alertas de comprovativos. No CRM não existe qualquer campo.
- **Lacuna exacta:** (a) falta um campo visível no painel; (b) falta validação E.164 no formulário; (c) falta auditoria (quem alterou, quando, valor anterior/novo); (d) falta separação por finalidade — o mesmo valor serve os alertas de comprovativos, pelo que reutilizá-lo para o destino comercial mistura dois fluxos; (e) falta configuração por canal (501/050) se vier a ser necessária; (f) a flag de activação e a allowlist piloto estão só em .env.
- **Proposta para decisão (não implementada):** criar um parâmetro dedicado no painel «Whatsapp Settings» (por exemplo kiesse_commercial_handoff_target, opcionalmente por canal), com validação E.164, permissão setting_update e registo de auditoria, lido antes de whatsapp_handoff_number. Requer aprovação da gestão antes de qualquer alteração de UI.

#### Configurado vs. desenvolvido

| Tipo | Item | Onde | Justificação |
|---|---|---|---|
| Configurado | Nada alterado em core_settings | Painel mbanji.ao | whatsapp_handoff_number é lido em produção pelos alertas de comprovativos; não é comprovadamente inerte. Continua vazio. |
| Configurado | KIESSE_COMMERCIAL_HANDOFF_NOTIFY_ENABLED=false mantido | .env da mbanji.ao | Restrição: não activar a notificação geral. |
| Desenvolvido | Destino resolvido por ordem: override explícito → setting_item('whatsapp_handoff_number') → .env KIESSE_COMMERCIAL_HANDOFF_TARGET_PHONE → nenhum | modules/Whatsapp/Services/Crm/KiesseCommercialHandoffService.php | Remover o hardcoding do 504 e dar prioridade ao parâmetro do painel (Configuração Primeiro). |
| Desenvolvido | Validação E.164 (8–15 dígitos, sem zero inicial; aceita +, espaços, hífenes e listas separadas por vírgula) | Mesmo serviço | Evitar destinos inválidos. |
| Desenvolvido | Removido o número por omissão no código | Mesmo serviço e config/kiesse_commercial_handoff.php | Sem hardcoding; se nada estiver configurado, não há envio (target_not_configured) e a mensagem ao cliente omite o contacto. |
| Pendente de decisão | Campo dedicado no painel com validação, permissões e auditoria | Painel mbanji.ao (proposta acima) | Lacuna de UI; não implementado sem aprovação. |
| Pendente de decisão | Remover defaults 504 no CRM | Branch CRM kiesse/commercial-handoff-notify | CRM não envia; alterar só após decisão. |

- **Backups:** KiesseCommercialHandoffService.php.bak-20261220-cfgfirst e kiesse_commercial_handoff.php.bak-20261220-cfgfirst. Sem commit novo no git local da mbanji.ao (HEAD continua 2f3e866).
- **Testes:** php -l PASS nos ficheiros alterados e nos chamadores; teste isolado (transacção revertida, Http::fake(), telefones sintéticos, cache de settings reposto) **27/27 PASS**: flag OFF; fallback .env com painel vazio; painel válido prevalece; painel inválido/curto cai no .env; lista usa o primeiro válido; override explícito; apresentação e mensagem ao cliente seguem o valor configurado; sem destino → sem número e mensagem sem contacto; escalate regista o destino do painel e, com painel vazio, o do .env; pausa isolada por canal; dedupe por operation_id; sem destino e activação forçada → target_not_configured sem envio; 0 pedidos HTTP; core_settings inalterado; tabela de notificações com 0 registos.
- **Rollback:** repor os dois ficheiros .bak-20261220-cfgfirst (menos de 1 minuto).
- **Integridade:** #1000127 (approval_id=41) e #1000128 (approval_id=42) intactos e pending (0,00); KIESSE_COMMERCIAL_HANDOFF_NOTIFY_ENABLED=false; kiesse_commercial_handoff_notifications com 0 registos; migração 082 não aplicada; P3 DESACTIVADO (whatsapp_config com 0 linhas no workspace Mbanji); 0/8 automações activas; mbanji.ao único emissor Meta; mbanji.ao HTTP 200, crm.mbanji.ao HTTP 200 (via /login). Sem merge nem deploy.

### 5.21 Auditoria read-only dos testes interactivos #1000127 / #1000128 e proposta de campo dedicado 504 na UI — 20/12/2026 (15:15–15:30 WAT)

**Âmbito:** auditoria estritamente read-only (MySQL e logs da mbanji.ao, Supabase do CRM) dos testes interactivos executados pela gestão no WhatsApp piloto (Parceiros 050) e no CRM entre 14:56 e 15:15 WAT. Sem alterações de código, configuração ou dados; sem merge, deploy ou activação.

#### Canal Parceiros 050 — PASS (confirmado por espelho CRM e fila do piloto)

Todas as mensagens espelhadas na janela 13:30–14:30 UTC (14:30–15:30 WAT) estão na conversa piloto e têm o prefixo [Parceiros 050]; todas com estado delivered.

| Hora (WAT) | Evento espelhado [Parceiros 050] |
|---|---|
| 14:58–14:59 | CONFIRMAR #1000127 → pedido de segunda confirmação (botão) |
| 15:07 | [Botão] Sim, confirmar → «Decisao nao confirmada, ja executada ou expirada» (botão de 14:59 expirado, validade de 3 minutos) |
| 15:08 | RESERVAS (2 consultas) → #1000127 continua «a aguardar a sua decisão» |
| 15:08 | CONFIRMAR #1000127 → novo pedido de segunda confirmação |
| 15:08 | [Botão] Sim, confirmar |
| 15:09 | Uma única resposta «✅ Disponibilidade confirmada — Reserva #1000127» |
| 15:10 | RECUSAR #1000128 → pedido de segunda confirmação |
| 15:10 | [Botão] Sim, recusar → uma única resposta «❌ Disponibilidade recusada — Reserva #1000128 … pagamento continua bloqueado» |

- Fila do piloto Parceiros: todas as respostas de saída da janela com estado sent/ok/delivered.
- Base mbanji.ao: aprovação 41 (#1000127) = approved, decidida às 15:09:02; aprovação 42 (#1000128) = rejected, decidida às 15:10:36; exactamente uma linha de aprovação por reserva. Reservas: #1000127 status unpaid, #1000128 status cancelled; ambas 0,00 AOA, paid 0,00, payment_id NULL, gateway NULL.

#### CRM — pipelines actualizados, sem duplicações

- kiesse_booking_projection: 4 linhas (2 reservas × papéis clientes/parceiros), todas test_mode=true, revision 1, shadow_has_reference=false, shadow_amount_minor=0.
- deals: exactamente 4 negócios «[TESTE INTERNO] Reserva #…», valor 0,00 AOA:

| Reserva | Pipeline | Etapa |
|---|---|---|
| #1000127 | Kiesse Parceiros — Operações | Disponibilidade aprovada |
| #1000127 | Kiesse Clientes — Reservas | Aprovada — aguarda pagamento |
| #1000128 | Kiesse Parceiros — Operações | Disponibilidade recusada |
| #1000128 | Kiesse Clientes — Reservas | Recusada ou expirada |

- 0 duplicações: 4 projecções e 4 negócios; 28 mensagens espelhadas na janela, 28 message_id distintos.

#### Notificação ao cliente no canal Clientes 501 — NÃO PASS (ausência explicada por código e dados; não houve tentativa de envio)

- Evidência de ausência: a sessão WhatsApp 501 do piloto não tem qualquer mensagem depois das 14:10:56 WAT (apenas os testes de saudação das 14:07 e 14:10 WAT). No espelho CRM, as últimas mensagens [Clientes 501] do dia são das 14:10 WAT; nenhuma mensagem [Clientes 501] existe na janela dos testes, e todas as mensagens do dia que mencionam #1000127/#1000128 são [Parceiros 050].
- Causa técnica (código em produção):
  1. O fluxo de decisão do parceiro no WhatsApp (PartnerReservationCommands, tipo decide) chama AvailabilityApprovalWorkflow::decide, que só altera estados e sincroniza o CRM (KiesseBookingSyncService, que actualiza negócios e não envia WhatsApp). Depois chama AvailabilityApprovalNotification::send.
  2. AvailabilityApprovalNotification::send só envia e-mail ao endereço da reserva. As duas reservas têm e-mail vazio, pelo que nada é enviado (nem e-mail).
  3. O único envio WhatsApp ao cliente após aprovação é o job SendApprovedPaymentReference, agendado apenas se state=approved E a reserva tiver meta kiesse_source=whatsapp ou kiesse_whatsapp_web_followup=1. As reservas sintéticas #1000127/#1000128 não têm nenhuma dessas metas (só metas de sincronização CRM), logo o job não foi agendado. jobs = 0 pendentes; não existe meta kiesse_whatsapp_payment_notice.
  4. Mesmo que fosse agendado, o job exige total > 0 (reservas a 0,00 Kz seriam inelegíveis) e envia uma referência Multicaixa, não um simples aviso de decisão.
  5. Para a recusa (#1000128) não existe qualquer caminho WhatsApp para o cliente: a notificação de recusa é apenas por e-mail.
- O utilizador cliente 180 está blocked, sem telefone e com e-mail em domínio example.invalid; contudo, o telefone das reservas é o do piloto autorizado. A ausência não se deve a telefone sintético na reserva nem a falha de entrega: o envio ao 501 simplesmente não está implementado neste caminho para estas reservas.
- KIESSE_BOOKING_SYNC_TEST_MODE=true (mbanji.ao e CRM) marca as projecções como teste, mas não é a causa: o sincronizador não envia mensagens WhatsApp.
- storage/logs/laravel-2026-12-20.log: última entrada às 14:56:10; nenhuma entrada entre 14:56 e 15:20 WAT (o fluxo não regista sucesso nem supressão). failed_jobs: 4 registos, todos de 20–22/11/2026, nenhum ligado a estas reservas.
- **Classificação: NÃO PASS — ausência explicada por lacuna funcional** (não existe notificação WhatsApp ao cliente 501 após decisão do parceiro para reservas sem origem WhatsApp; para recusa não existe em nenhum caso). Não declarar PASS sem evidência de entrega ao 501. Eventual desenvolvimento de aviso ao cliente deve seguir CONFIGURAÇÃO PRIMEIRO e depende de decisão da gestão.

#### Pagamentos, dedupe e integridade

- 0 pagamentos para #1000127/#1000128 (bc_booking_payments); 0 pagamentos criados em 20/12/2026; último pagamento registado em 11/12/2026. 0 referências ProxyPay/Multicaixa associadas (bc_booking_payment_meta sem linhas destas reservas; última referência ProxyPay de 11/12/2026). 0 comprovativos (kiesse_payment_proofs). shadow_has_reference=false nas 4 projecções.
- Outbox de espelho mbanji.ao → CRM desde 14:50 WAT: 93 eventos, 93 entregues (HTTP 200), 0 falhados, 0 pendentes.
- kiesse_commercial_handoff_notifications: 0 registos; KIESSE_COMMERCIAL_HANDOFF_NOTIFY_ENABLED=false.
- P3 DESACTIVADO (whatsapp_config com 0 linhas no workspace Mbanji); 0/8 automações activas; kiesse_booking_automation_events vazio; g_proxypay_enable=1 e g_proxypay_sandbox vazio (produção inalterada); mbanji.ao HTTP 200; crm.mbanji.ao/api/health HTTP 200.

#### Proposta de campo dedicado 504 na UI (CONFIGURAÇÃO PRIMEIRO — proposta, não implementada)

- **Onde:** painel mbanji.ao, Admin → Settings → Whatsapp Settings, nova sub-secção «Encaminhamento Comercial Kiesse». Justificação: a mbanji.ao é o único emissor Meta e é onde a decisão de envio é tomada; o CRM apenas regista o evento. No CRM, no máximo, leitura informativa do destino (fase posterior, opcional).
- **Campos propostos (separados de whatsapp_handoff_number, que continua reservado aos alertas de comprovativos):**
  - kiesse_commercial_handoff_enabled_clientes_501 e kiesse_commercial_handoff_enabled_parceiros_050 (activação por canal; por omissão desligado);
  - kiesse_commercial_handoff_target (destino global) e, opcionalmente, override por canal;
  - kiesse_commercial_handoff_pilot_allowlist (lista de telefones autorizados em piloto);
  - kiesse_commercial_handoff_template_name e idioma (template UTILITY para fora da janela de 24h).
- **Validação, permissões e auditoria:** validação E.164 obrigatória no formulário (rejeitar gravação inválida, sem apagar o valor anterior); permissão setting_update (ou permissão específica de administrador); registo de auditoria com utilizador, campo, valor anterior, valor novo, data/hora e IP. Ordem de leitura: painel → .env (transição) → sem destino = não enviar.
- **Remoção de hardcoding pendente:** defaults do 504 na branch CRM kiesse/commercial-handoff-notify (commercial-handoff.ts, native-mirror.ts, migração 082 não aplicada) e número 504 escrito no código da ferramenta Parceiros contactar_equipa_mbanji.
- Nada implementado; requer aprovação da gestão. Notificação 504 permanece desligada.


### 5.22 Painel dedicado «Encaminhamento Comercial Kiesse», aviso idempotente ao cliente 501 e novas fixtures piloto 0 Kz (20/12/2026)

Execução aprovada pela gestão seguindo estritamente a regra permanente **CONFIGURAÇÃO PRIMEIRO**, sem activar envios gerais, sem merge em `main` do CRM e sem publicação em produção do CRM.

#### 1. Aplicação da regra CONFIGURAÇÃO PRIMEIRO (o que foi configurado vs. desenvolvido)

- **Configurado na aplicação (`mbanji.ao` → `Admin → Settings → Whatsapp Settings`, tabela `core_settings`, com registo de auditoria em `kiesse_setting_audit_logs`):**
  - `kiesse_commercial_handoff_enabled_clientes_501 = 0` (OFF por omissão);
  - `kiesse_commercial_handoff_enabled_parceiros_050 = 0` (OFF por omissão);
  - `kiesse_commercial_handoff_target` configurado com o destino comercial oficial (E.164 validado), bem como os overrides por canal `kiesse_commercial_handoff_target_clientes_501` e `kiesse_commercial_handoff_target_parceiros_050`;
  - `kiesse_commercial_handoff_pilot_allowlist` restrito ao número piloto autorizado;
  - `kiesse_commercial_handoff_template_name` vazio até aprovação Meta do template `UTILITY` `kiesse_commercial_handoff_alert` (`pt_PT`);
  - `kiesse_client_decision_notify_enabled = 0` (envio geral OFF), `kiesse_client_decision_notify_pilot_only = 1` (modo piloto estrito ON), `kiesse_client_decision_notify_pilot_allowlist` restrito ao número piloto autorizado;
  - `kiesse_client_decision_template_approved = kiesse_booking_approved_multicaixa` e `kiesse_client_decision_template_declined = kiesse_booking_declined_or_expired` (reutilização directa dos templates `UTILITY` já aprovados na Meta);
  - `whatsapp_handoff_number` mantido **separado e intocado** (vazio, reservado aos alertas de comprovativos `PaymentProofNotifier` e protegido contra apagamento acidental ao gravar a página).
- **Desenvolvido por lacuna real (com justificação):**
  1. **Painel dedicado + validação E.164 + permissão + auditoria (`mbanji.ao`, commit local `c328601`):** a vista `Admin → Settings → Whatsapp Settings` não possuía campos editáveis para o destino comercial nem validação E.164/auditoria. Foram criados `KiesseSettingsManager`, a tabela aditiva `kiesse_setting_audit_logs`, os campos dedicados em `SettingClass.php` (com `filter_values_callback`, sob permissão `setting_update`) e as duas sub-secções em `whatsapp.blade.php`. Valores E.164 inválidos são rejeitados com mensagem clara sem sobrescrever o valor anterior válido.
  2. **Remoção total de números hardcoded (`mbanji.ao` e CRM):**
     - Na `mbanji.ao`: `KiesseCommercialHandoffService` passou a ler exclusivamente as chaves dedicadas do painel (override por canal → global → fallback `.env` → vazio/não envia), sem tocar em `whatsapp_handoff_number`; `KiessePartnerTools` (`contactar_equipa_mbanji` e descrição de `transferir_humano`), `KiessePartnerAgentService`, `AgentService` e `AgentTools` passaram a ler o destino comercial dinamicamente do painel.
     - No CRM (`hjmiguel/wacrm`, branch `kiesse/commercial-handoff-notify`, commit `0cd082b6`, sem merge em `main`): removidos os defaults fixos em `commercial-handoff.ts`, `native-mirror.ts` e `082_kiesse_commercial_handoff_audit.sql` (`target_phone` passa a ser explícito ou `null`, adicionando o estado `target_not_configured`), e adicionado o payload sanitizado do template `UTILITY` `kiesse_commercial_handoff_alert` (`pt_PT`, 5 variáveis) em `scripts/kiesse-meta-templates-payload.json`.
  3. **Aviso WhatsApp idempotente ao cliente 501 após aprovação e recusa (`mbanji.ao`, commit local `c328601`):** lacuna identificada na secção 5.21. Criada a tabela aditiva `kiesse_client_decision_notifications` (`UNIQUE(booking_id, decision)`) e o serviço `KiesseClientDecisionNotifier` ligado em `AvailabilityApprovalWorkflow::decide` (`DB::afterCommit`). Regras implementadas: emissor único `mbanji.ao` (`WhatsappClient::forChannel('clients')`, com espelho automático `[Clientes 501]` no CRM); 100% inerte para clientes fora da allowlist piloto enquanto `enabled=0` e `pilot_only=1`; nunca cria referências Multicaixa/ProxyPay nem pagamentos reais; para `0 Kz` envia apenas notificação de teste segura dentro da janela Meta de 24h (e na recusa fora de janela reutiliza o template aprovado `kiesse_booking_declined_or_expired`; na aprovação `0 Kz` fora de janela regista `meta_window_closed` sem forçar texto livre nem usar template de pagamento); logging estruturado sem PII.

#### 2. Testes e validação CI/build

- **CRM (`hjmiguel/wacrm`, branch `kiesse/commercial-handoff-notify`, commit `0cd082b6`):** `npx tsc --noEmit` (0 erros), `npm run lint` (0 erros), `npm test` (194/194 ficheiros, 2.118/2.118 testes) e `npm run build` todos em **PASS**. 0 ocorrências de número comercial hardcoded no repositório.
- **`mbanji.ao` (`bc-cms`, commit local `c328601`):** `php -l` em 9/9 ficheiros PHP (**PASS**); suite isolada em transacção revertida + `Http::fake()` com **15/15 asserções em PASS** (preservação de `whatsapp_handoff_number`, normalização/rejeição E.164 sem apagar valor anterior, escrita de auditoria em `kiesse_setting_audit_logs`, override por canal 501/050, leitura dinâmica em `contactar_equipa_mbanji`, aprovação/recusa `0 Kz` em janela aberta e fechada, reutilização do template aprovado `kiesse_booking_declined_or_expired`, idempotência por `UNIQUE(booking_id, decision)` e bloqueio estrito para clientes fora da allowlist piloto).

#### 3. Novas fixtures piloto 0 Kz preparadas (sem envios reais)

- Sem repetir `#1000127`/`#1000128` (preservados) e com **0 mensagens reais enviadas** e **0 referências ProxyPay geradas**:
  - **Fixture de aprovação:** reserva sintética `#1000129` (`approval_id=43`, `space #133` `draft`, `0,00 AOA`, `2027-12-03` a `2027-12-05`, estado `pending`, expira em 48h);
  - **Fixture de recusa:** reserva sintética `#1000130` (`approval_id=44`, `space #133` `draft`, `0,00 AOA`, `2027-12-10` a `2027-12-12`, estado `pending`, expira em 48h).

#### 4. Estratégia de rollback (< 2 min) e estado de integridade

- **Rollback `mbanji.ao`:** desactivar no painel (`kiesse_client_decision_notify_pilot_only = 0` e todas as flags `= 0`) para efeito imediato (< 10 s), ou reverter o código com `git revert c328601` / restauração dos backups `.bak-20261220-ui504` + `php artisan view:clear && php artisan cache:clear`.
- **Rollback CRM:** `main` permanece intacto em `f9a6f234` (nenhum merge nem deploy efectuado); basta não fazer merge da branch `kiesse/commercial-handoff-notify`.
- **Integridade confirmada:** **P3 DESACTIVADO** (`whatsapp_config = 0`), **0/8 automações activas**, notificação comercial `504` desligada em ambos os canais (`0` registos em `kiesse_commercial_handoff_notifications`), aviso cliente `501` em modo piloto estrito (`enabled=0`, `pilot_only=1`, `0` registos em `kiesse_client_decision_notifications`), ProxyPay produção inalterado (`g_proxypay_enable=1`, `g_proxypay_sandbox` vazio), `mbanji.ao` e `crm.mbanji.ao/api/health` em `HTTP 200`.

### 5.23 Falha do link de confirmação no Parceiros 050 (15:37 WAT) e preparação do ensaio piloto do resumo 504 — 20/12/2026 (15:40–15:50 WAT)

Investigação e preparação executadas seguindo a regra permanente **CONFIGURAÇÃO PRIMEIRO**, sem executar decisões, sem enviar mensagens WhatsApp reais e sem expor códigos, links ou credenciais.

#### 1. Falha do link de confirmação no canal Parceiros 050 às 15:37 WAT

- **Evidência:** histórico da sessão Parceiros 050 — às 15:37:44 WAT o piloto enviou `RESERVAS`; às 15:37:48 WAT a Kiesse respondeu que a sessão tinha expirado e que o reenvio do link de confirmação para o e-mail tinha falhado («limite de envios ou falha temporária»). A resposta do bot foi entregue (`delivered`).
- **Causa exacta: limite diário de envios atingido (não foi falha de SMTP/e-mail).** Em `PartnerReservationCommands::issueOtp`, cada emissão do link + código está limitada a **5 envios por dia civil (hora de Luanda)** e a um intervalo mínimo de 90 segundos entre envios. O estado de autenticação do parceiro piloto (`kiesse_partner_whatsapp_auth`) regista `day_count = 5`, `send_day = 2026-12-20` e `last_sent_at = 15:13:07 WAT`. Como a tentativa das 15:37 não alterou `last_sent_at`, o pedido foi recusado **antes** de gerar/enviar o e-mail (se tivesse havido falha de envio, o registo teria sido actualizado). Os envios bem-sucedidos do dia correspondem às autenticações concluídas registadas às 08:41, 13:57, 14:13, 14:57 e 15:13 WAT (5 no total). O intervalo de 90 segundos não estava em causa (último envio às 15:13).
- **Sessão expirada:** a última autenticação (15:13 WAT) era válida por 15 minutos (até 15:28 WAT), pelo que às 15:37 a sessão já tinha expirado — comportamento de segurança esperado.
- **Expiração do limite:** o contador reinicia quando muda o dia civil em Luanda, ou seja, a partir de **21/12/2026 às 00:00 WAT** será possível pedir novo link. Não foi alterado o contador nem contornado o limite.
- **Método oficial de autenticação seguro:** após as 00:00 WAT de 21/12/2026, enviar `RESERVAS` ao Parceiros 050; a Kiesse envia para o e-mail registado da conta de parceiro um link de confirmação e um código alternativo de 6 dígitos (válidos 10 minutos, utilização única). O parceiro confirma pelo link no e-mail ou envia o código no WhatsApp (nunca partilhar código/link). Em alternativa, para consulta directa, usar o painel autenticado `https://mbanji.ao/login`. As fixtures #1000129/#1000130 expiram apenas a 22/12/2026 às 15:32/15:33 WAT, pelo que continuam utilizáveis depois da reinicialização do limite.

#### 2. Preparação do ensaio do resumo comercial 504 (allowlist estrita do piloto)

- **Auditoria de isolamento (`KiesseCommercialHandoffService::escalate`):** a allowlist é resolvida do painel (`kiesse_commercial_handoff_pilot_allowlist`) com fallback `.env`; quando não está vazia, qualquer telefone de origem fora da lista é registado como `suppressed_not_pilot` e **não há envio**. A verificação ocorre depois da flag de canal e não é contornada por `force_enabled`. Únicos chamadores: `AgentTools::transferirHumano` (Clientes 501) e `KiessePartnerTools::transferir_humano` (Parceiros 050).
- **Teste isolado (transacção revertida + `Http::fake()`), com flag forçada ON:** 6 origens sintéticas fora da allowlist (incluindo variantes sem indicativo e o próprio número comercial) → `suppressed_not_pilot`; piloto em 501 e 050 → passa a allowlist e é bloqueado apenas pela janela Meta (`meta_window_closed`, sem template). **12/12 PASS**, 0 pedidos HTTP, tabelas de notificações/pausas inalteradas.
- **Configurado (painel `mbanji.ao` → `Admin → Settings → Whatsapp Settings` → «Encaminhamento Comercial Kiesse», via `KiesseSettingsManager::updateSettingWithAudit`):** `kiesse_commercial_handoff_enabled_clientes_501 = 1` e `kiesse_commercial_handoff_enabled_parceiros_050 = 1` **temporariamente, apenas para o ensaio piloto** (auditoria ids 22 e 23, 15:44 WAT). Mantidos: allowlist = apenas o piloto autorizado; destinos 501/050 = número comercial oficial; `kiesse_commercial_handoff_template_name` vazio. Ressalva: a allowlist só isola enquanto não estiver vazia no painel **e** no `.env`; não a limpar durante o ensaio.
- **Desenvolvido:** nada nesta intervenção (os parâmetros necessários já existem no painel).

#### 3. Janela Meta 24h e template UTILITY

- A janela Meta de 24h entre o número comercial 504 e o Clientes 501 está **fechada** (não existe sessão 501 do 504; `hasOpen24hWindow` = falso). Pode ser aberta oficialmente se o número comercial 504 enviar uma mensagem não transaccional ao Clientes 501 (ex.: «Teste de janela comercial»); a mensagem recebida cria/actualiza a sessão 501 desse número e abre a janela por 24h.
- Consulta Graph API (v26.0, token usado apenas em memória) à WABA do 501: `kiesse_commercial_handoff_alert` **não existe**. Existe o template aprovado `kiesse_handoff_alert` (UTILITY, `pt_PT`, 3 variáveis), mas inclui o telefone do cliente e não contém canal de origem nem ligação ao CRM, pelo que não cumpre a minimização definida para o resumo 504 e não foi reutilizado.
- **Não foi submetido** o template `kiesse_commercial_handoff_alert`: a gestão condicionou a submissão a ser necessária, e a abertura da janela pelo próprio 504 permite o ensaio sem template. Sem janela aberta e sem template, o sistema regista `meta_window_closed` e não envia texto livre. Atenção: se o gatilho ocorrer com a janela fechada, a operação fica registada e o canal de origem fica pausado; novas tentativas ficam `suppressed_paused` até retoma manual no CRM.

#### 4. Gatilhos para o ensaio (WhatsApp piloto)

- **Clientes 501:** enviar exactamente `APOIO HUMANO` (gatilho determinístico para o número piloto, que é parceiro registado neste canal) → chama `transferir_humano`.
- **Parceiros 050:** enviar «Quero falar com a equipa comercial da Mbanji, por favor encaminhe a minha conversa para atendimento humano.» → a IA chama `transferir_humano` (não exige autenticação de parceiro).
- O encaminhamento pausa apenas o canal de origem; recomenda-se fazer o ensaio 504 **depois** das decisões #1000129/#1000130 no 050, ou retomar o canal no CRM antes delas.
- Resultado esperado com janela aberta: 1 resumo minimizado de 5 campos no 504 por canal, registado em `kiesse_commercial_handoff_notifications` como `sent`.

#### 5. Integridade

- `#1000129` (`approval_id=43`) e `#1000130` (`approval_id=44`) continuam `pending`, reservas `processing`, `0,00 AOA`, `paid = 0,00`, sem `payment_id`/`gateway`; nenhuma decisão executada.
- `kiesse_client_decision_notify_enabled = 0`, `kiesse_client_decision_notify_pilot_only = 1`; `kiesse_commercial_handoff_notifications = 0`; `kiesse_client_decision_notifications = 0`; piloto sem pausa em 501 nem 050.
- **P3 DESACTIVADO** (`whatsapp_config = 0` no workspace Mbanji do CRM), **0/8 automações activas**, `whatsapp_handoff_number` vazio/intacto, `mbanji.ao` e `crm.mbanji.ao/api/health` em `HTTP 200`. 0 mensagens reais enviadas.
- **Rollback (< 10 s):** repor `kiesse_commercial_handoff_enabled_clientes_501 = 0` e `kiesse_commercial_handoff_enabled_parceiros_050 = 0` no painel.


### 5.24 Abertura da janela Meta 24h (comercial 504 → Clientes 501) e submissão do template UTILITY `kiesse_commercial_handoff_alert` — 20/12/2026 (16:01–16:05 WAT)

Verificação executada seguindo a regra permanente **CONFIGURAÇÃO PRIMEIRO**, sem alterar código, sem executar decisões, sem enviar resumo ao 504 e sem expor tokens, códigos ou credenciais.

#### 1. Janela Meta 24h do número comercial 504 no Clientes 501 — ABERTA

- Às **16:01 WAT** de 20/12/2026 foi enviada, a partir da sessão comercial autenticada do número 504, uma única mensagem não transaccional («Teste de janela comercial») para o Kiesse Clientes 501; entregue com duplo visto.
- **Registo na `mbanji.ao`:** evento webhook `message` (id 3106) recebido às **16:01:14 WAT** e processado às 16:01:17 WAT; sessão `whatsapp_sessions` id 121 do número comercial criada às **16:01:15 WAT**, com a mensagem inbound `role=user` às `2026-12-20T16:01:15+01:00`. A fila do canal Parceiros 050 não recebeu nada do número comercial (último inbound 050 às 16:01:38 WAT, do piloto), confirmando a recepção no canal 501, cujo `phone_number_id` configurado corresponde a `+244 976 098 501` (WABA `878659905214238`).
- **Verificação pelo código exacto:** `KiesseCommercialHandoffService::hasOpen24hWindow('244976098504')` (existe sessão em `whatsapp_sessions` com `updated_at >= now() - 24h`) devolveu **`true`** às 16:02:25 WAT.
- **Validade:** a janela expira a **21/12/2026 às 16:01:15 WAT** (24h após a mensagem inbound).
- **Efeito lateral observado:** a Kiesse respondeu automaticamente à mensagem do número comercial com a saudação padrão de boas-vindas (16:01:16 WAT; estados `sent`/`delivered`/`read` às 16:01:18–16:01:19 WAT). Não é um resumo de encaminhamento: `kiesse_commercial_handoff_notifications` continua com **0** registos. O número comercial não ficou em atendimento humano (`human_takeover = 0`).

#### 2. Template UTILITY `kiesse_commercial_handoff_alert` — NÃO SUBMETIDO (rejeitado pela Meta)

- Consulta prévia `GET /v21.0/878659905214238/message_templates?name=kiesse_commercial_handoff_alert` (token usado apenas em memória): `data: []` — o template não existia.
- Submissão `POST /v21.0/878659905214238/message_templates` às 16:03 WAT com o payload exacto da branch `kiesse/commercial-handoff-notify` (`scripts/kiesse-meta-templates-payload.json`: `pt_PT`, `UTILITY`, corpo com 5 variáveis e rodapé): **HTTP 400**, `code 100`, `error_subcode 2388299` — «As variáveis não podem estar no início nem no final do modelo.» O corpo termina na variável `{{5}}`, o que a Meta não permite.
- Consulta posterior: `data: []` — nenhum template criado, nenhum `template_id`.
- `kiesse_commercial_handoff_template_name` mantido **vazio** (sem alteração, sem novo registo de auditoria).
- **Correcção proposta (requer validação):** acrescentar texto fixo após `{{5}}` (por exemplo, terminar a linha com pontuação ou uma frase fixa) e voltar a submeter. Não foi alterado nem resubmetido sem aprovação. O ensaio não depende do template enquanto a janela 24h estiver aberta.

#### 3. Flags piloto e integridade

| Parâmetro (painel `Admin → Settings → Whatsapp Settings`) | Valor |
|---|---|
| `kiesse_commercial_handoff_enabled_clientes_501` | `1` (temporário, só ensaio piloto) |
| `kiesse_commercial_handoff_enabled_parceiros_050` | `1` (temporário, só ensaio piloto) |
| `kiesse_commercial_handoff_target` | número comercial 504 |
| `kiesse_commercial_handoff_target_clientes_501` | número comercial 504 |
| `kiesse_commercial_handoff_target_parceiros_050` | número comercial 504 |
| `kiesse_commercial_handoff_pilot_allowlist` | apenas o piloto autorizado |
| `kiesse_commercial_handoff_template_name` / `_lang` | vazio / `pt_PT` |
| `kiesse_client_decision_notify_enabled` | `0` (envio geral OFF) |
| `kiesse_client_decision_notify_pilot_only` | `1` |
| `kiesse_client_decision_notify_pilot_allowlist` | apenas o piloto autorizado |

- `KIESSE_COMMERCIAL_HANDOFF_NOTIFY_ENABLED=false` no `.env`; `whatsapp_handoff_number` vazio/intacto; auditoria `kiesse_setting_audit_logs` com último registo id 23 (15:44 WAT), sem alterações nesta intervenção.
- `kiesse_commercial_handoff_notifications = 0`; `kiesse_client_decision_notifications = 0`; piloto sem pausa (`kiesse_conversation_handoffs` do piloto em `paused = 0`, `manual_resume`).
- `#1000129` (`approval_id=43`) e `#1000130` (`approval_id=44`) continuam `pending`, sem decisão; reservas `processing`, `0,00 AOA`, `paid = 0,00`, sem `payment_id`/`gateway`; 0 pagamentos.
- **P3 DESACTIVADO** (`whatsapp_config = 0` no workspace Mbanji do CRM), **0/8 automações activas**, `mbanji.ao` e `crm.mbanji.ao/api/health` em `HTTP 200`. Nenhum resumo enviado ao 504.

#### 4. Encerramento do ensaio (após o teste do Heitor)

1. Depois de o Heitor disparar `APOIO HUMANO` no Clientes 501 a partir do WhatsApp piloto, verificar `kiesse_commercial_handoff_notifications` (esperado: 1 registo `sent` para o canal `clientes`) e o espelho no CRM, sem repetir o gatilho.
2. No painel `mbanji.ao` → `Admin → Settings → Whatsapp Settings` → «Encaminhamento Comercial Kiesse», repor `kiesse_commercial_handoff_enabled_clientes_501 = 0` e `kiesse_commercial_handoff_enabled_parceiros_050 = 0` e gravar (rollback < 10 s, com auditoria). Confirmar depois na BD que ambas estão a `0`.
3. Se o ensaio tiver pausado o canal 501 do piloto, retomar o canal no CRM.
4. Não limpar a allowlist nem alterar destinos, P3 ou automações. As decisões `#1000129`/`#1000130` continuam reservadas ao Heitor, pelo método oficial de autenticação do 050 após as 00:00 WAT de 21/12/2026.

### 5.25 Resumo instrucional pós-pedido de reserva no WhatsApp Clientes e campo editável «Próximos passos» — 20/12/2026 (19:40–20:00 WAT)

Pedido do Heitor (20/12/2026): a mensagem enviada ao cliente depois de «Confirmar pedido» (exemplo `#1000131`) era curta (4 linhas) e devia passar a ser um resumo completo e instrucional, no estilo Booking.com. Proposta aprovada; implementação feita apenas na `mbanji.ao` (`bc-cms`), sem envios reais.

#### 1. Inventário (Configuração Primeiro)
- A mensagem pós-pedido é gerada de forma determinística em `modules/Whatsapp/Services/AgentService.php` (ramo `kreview:confirm` do `ClientBookingReview`), com texto fixo de 4 linhas, e segue como **legenda da foto** da oferta (limite Meta de 1024 caracteres; `WhatsappClient::sendImage` trunca silenciosamente a 1024).
- Não existia nenhum campo no painel para editar esse texto.
- Outra mensagem pós-reserva existente: `KiesseSiteBookingNotificationService` (reservas feitas no site → WhatsApp), com formato próprio e formal, desactivada por omissão e que exclui reservas de origem WhatsApp/CRM. Ficou **fora do âmbito** (não alterada).

#### 2. O que exigiu desenvolvimento
- **Novo** `modules/Whatsapp/Services/KiesseBookingSummaryFormatter.php`: formatador dedicado e factual (cabeçalho com número real e estado; `Alojamento`/`Serviço` com localização; `Estadia`/`Detalhes` por vertente — `space`/`hotel`/`car` com check-in/check-out ou início/fim e noites/dias, quarto e quantidade em hotel, hora/duração/quantidade em boat, datas e pessoas em tour/event; `Titular` com nome e contactos do próprio titular quando existem; `Resumo de valores` com subtotal/taxas só se taxas > 0 e total em formato pt-AO; `Próximos passos`). Omite linhas e separadores de campos vazios.
- `ClientBookingReview::prepare`: guarda na cache da revisão (`summary_meta`) os metadados factuais (título, localização da oferta, datas, hóspedes/adultos/crianças, quarto e nome do quarto, quantidade, hora/duração, nome do titular, subtotal, taxas, total). Revisões em cache anteriores à alteração usam um fallback factual a partir do input guardado e do total cotado.
- `AgentService`: após criação bem-sucedida do pedido, usa o formatador. **Limite de legenda:** se o resumo tiver ≤ 1024 caracteres, segue como legenda da foto (comportamento actual); se exceder 1024, a foto é enviada com a legenda curta `*Pedido de reserva registado — #<id>*` e o resumo completo segue logo a seguir como mensagem de texto (evita truncagem silenciosa). Texto total limitado a 4096 caracteres.
- **Novo parâmetro editável** `kiesse_booking_summary_next_steps` em `Admin → Settings → Whatsapp Settings`, subsecção **«Resumo de Pedido de Reserva (WhatsApp Clientes)»**, pré-preenchido com o texto por omissão aprovado (4 passos). Validação em `KiesseSettingsManager`: máximo 450 caracteres (acima disso é rejeitado e o valor anterior é preservado), vazio repõe o texto por omissão, remoção de HTML e caracteres de controlo; permissão `setting_update` (já exigida pelo `SettingsController`); auditoria em `kiesse_setting_audit_logs`. Chave omitida do formulário preserva o valor anterior; `whatsapp_handoff_number` e restantes definições Kiesse protegidos como antes. O valor por omissão é aplicado pelo getter (não foi escrito na tabela de settings).

#### 3. Ficheiros, backups e commit
- Criado: `modules/Whatsapp/Services/KiesseBookingSummaryFormatter.php`.
- Editados: `ClientBookingReview.php`, `AgentService.php`, `Crm/KiesseSettingsManager.php`, `SettingClass.php`, `Views/admin/settings/whatsapp.blade.php`.
- Backups `.bak-20261220-booking-summary` dos 5 ficheiros editados (ignorados pelo git).
- Commit local em `bc-cms`: `388c097` (sem push).

#### 4. Testes isolados (sem envios à Meta, sem reservas criadas, escritas em transacção revertida)
- `php -l`: 6/6 ficheiros sem erros; vista Blade compila e renderiza com a nova subsecção e o texto por omissão pré-preenchido.
- Suite do resumo: **49/49 PASS** — exemplo `#1000131` (hotel, 28/12/2026–30/12/2026, 2 noites, 2 pessoas, quarto, subtotal/taxas/total) com **678 caracteres**; casos com e sem taxas (incluindo cêntimos); vertentes hotel, boat, tour, event e car; estado diferente de `AGUARDA_CONFIRMACAO_PARCEIRO`; omissão limpa de campos vazios; fallback de revisão antiga; detecção de texto > 1024 e legenda curta; bloco de 450 caracteres continua ≤ 1024 (897); leitura, validação, fallback e auditoria de `kiesse_booking_summary_next_steps`.
- Regressão `KiesseSettingsManager` / encaminhamento 504 / aviso 501: **22/22 PASS**.
- Nota operacional: as escritas de teste revertidas deixaram em cache (`rememberForever`) o valor de teste da nova chave, que ainda não existia na BD; a cache dessa chave (e da chave de template usada no teste) foi limpa e confirmou-se que o getter devolve o texto por omissão. A BD ficou sem linha para a nova chave e sem novos registos de auditoria.

#### 5. Integridade
- Nenhuma mensagem WhatsApp nem e-mail enviado; nenhuma reserva criada; `#1000129` (`approval_id=43`) e `#1000130` (`approval_id=44`) continuam `pending`.
- Flags inalteradas: encaminhamento comercial 504 por canal mantém o estado temporário do ensaio piloto com allowlist estrita; `kiesse_client_decision_notify_enabled = 0`; `whatsapp_handoff_number` vazio/intacto; `kiesse_commercial_handoff_notifications = 0`; `kiesse_client_decision_notifications = 0`. P3 e automações do CRM não foram tocados. `mbanji.ao` em `HTTP 200`; página de definições responde `HTTP 302` (redirecção para login, esperado sem sessão).

#### 6. Rollback
- `git revert 388c097` em `bc-cms` (ou repor os 5 ficheiros `.bak-20261220-booking-summary` e remover o formatador) + `php artisan view:clear`.

### 5.26 Auditoria da validação independente piloto (21/12/2026, 04:14–04:24 WAT) e correcção da sincronização de pausa `mbanji.ao → CRM`

Ensaio independente executado pelo Heitor no WhatsApp do `<parceiro piloto autorizado>` a **21/12/2026** (04:14–04:24 WAT), seguido de auditoria completa na BD/logs da `mbanji.ao` e no Supabase CRM, e correcção cirúrgica da lacuna de sincronização de pausa de IA no sentido `mbanji.ao → CRM`.

#### 1. Resultados auditados do ensaio (21/12/2026, WAT)

| Etapa | Hora (WAT) | Estado | Evidência auditada (BD / logs) |
|---|---|---|---|
| Autenticação canal `050` | 04:14 | **PASS** | Autenticação concluída e espelhada no Inbox CRM (`04:14:08 WAT`). |
| Aprovação `#1000129` (`approval_id=43`) via `050` | 04:19:02–04:19:05 | **PASS** | `bc_booking_availability_approvals.status = approved`; `bc_bookings.status = unpaid`, `total = 0.00`, `paid = 0.00`, `gateway = null`; `bc_booking_payments = 0`. Exactamente 1 notificação `501` (`kiesse_client_decision_notifications.id = 6`, `delivery_mode = text_24h`, `status = sent`, `delivered` às `04:19:05 WAT`, 0 duplicados). |
| Recusa `#1000130` (`approval_id=44`) via `050` | 04:19:36–04:19:40 | **PASS** | `bc_booking_availability_approvals.status = rejected`; `bc_bookings.status = cancelled`, `total = 0.00`, `paid = 0.00`, `gateway = null`; `bc_booking_payments = 0`. Exactamente 1 notificação `501` (`kiesse_client_decision_notifications.id = 7`, `delivery_mode = text_24h`, `status = sent`, `delivered` às `04:19:40 WAT`, 0 duplicados). |
| `APOIO HUMANO` no `501` + resumo ao comercial `504` | 04:24:07–04:24:11 | **PASS (envio 504)** | `kiesse_commercial_handoff_notifications.id = 43`, `operation_id = d5e7136f-a2d2-47d3-a92d-3f07c8c77db5`, `channel = clientes`, `status = sent`, `provider_message_id` (`wamid`) presente e `delivered` às `04:24:10 WAT`, **0 duplicados**. Ambas as mensagens espelhadas no Inbox CRM (`04:24:07` e `04:24:09 WAT`). |
| Pausa de IA no CRM após `APOIO HUMANO` | 04:24:08 | **FALHA DIAGNOSTICADA E CORRIGIDA** | Na `mbanji.ao`, o canal `clientes` ficou correctamente pausado (`whatsapp_sessions.human_takeover = 1` e `kiesse_conversation_handoffs.id = 5, channel = clientes, paused = 1`). No CRM, `kiesse_channel_handoffs` manteve o valor anterior de 20/12 (`paused = false`, `14:10 WAT`) por ausência de sincronização `mbanji.ao → CRM`. |

#### 2. Janela Meta, flags piloto, pipelines do CRM e P3 / automações

- **Janela Meta `504 → 501`:** sessão `whatsapp_sessions.id = 121` aberta em `20/12/2026 16:01:15 WAT` (`updated_at = 16:01:16 WAT`) → janela de 24h válida até **21/12/2026 16:01 WAT**.
- **Flags restritas ao piloto (`core_settings` na `mbanji.ao`):**
  - `kiesse_commercial_handoff_enabled_clientes_501 = 1` e `kiesse_commercial_handoff_enabled_parceiros_050 = 1` (restritos à allowlist do piloto autorizado);
  - `kiesse_commercial_handoff_target` / `_clientes_501` / `_parceiros_050` → número comercial `504`;
  - `kiesse_client_decision_notify_enabled = 0`, `kiesse_client_decision_notify_pilot_only = 1` (allowlist apenas do piloto autorizado);
  - `whatsapp_handoff_number` continua vazio/preservado.
- **Cartões nos 2 pipelines do CRM (0 duplicados, `value = 0.00`):**
  - `#1000129`: **Kiesse Clientes — Reservas** → `Aprovada — aguarda pagamento` (`04:19:03 WAT`); **Kiesse Parceiros — Operações** → `Disponibilidade aprovada` (`04:19:04 WAT`).
  - `#1000130`: **Kiesse Clientes — Reservas** → `Recusada ou expirada` (`04:19:37 WAT`); **Kiesse Parceiros — Operações** → `Disponibilidade recusada` (`04:19:37 WAT`).
  - `kiesse_booking_projection`: 4 linhas (`revision = 2`, `shadow_has_reference = false`, `shadow_amount_minor = 0`).
- **P3 e automações:** **P3 OFF** (`whatsapp_config = 0` no workspace Mbanji do CRM) e **0/8 automações activas**.

#### 3. Diagnóstico e correcção cirúrgica (Configuração Primeiro)

- **Inventário:** a dessincronização do estado de pausa de IA após `APOIO HUMANO` não era resolúvel por configuração no painel — o CRM lia `kiesse_channel_handoffs` (actualizada apenas no sentido `CRM → mbanji.ao` pelo botão do Inbox), enquanto o `KiesseCommercialHandoffService::escalate()` na `mbanji.ao` gravava apenas na BD local (`kiesse_conversation_handoffs`) sem notificar o CRM.
- **Correcção aplicada no CRM (`hjmiguel/wacrm` `main`, commit `f67673a5`):**
  - `src/lib/kiesse/native-mirror.ts`: adicionado `event_type: 'handoff_state'` (validação estrita de `channel` em `clientes|parceiros`, `contact_phone` E.164, `paused` booleano, `operation_id` UUID, `conversation_id` UUID opcional e `occurred_at` ISO UTC).
  - `src/app/api/kiesse/mirror/route.ts`: tratamento passivo do evento `handoff_state` (mesmo HMAC do mirror; zero envios Meta, zero IA, zero automações), resolvendo a conversa no `account_id` e fazendo `upsert` em `kiesse_channel_handoffs` com protecção contra replays antigos (`confirmed_at > occurred_at`) e isolamento estrito por canal.
  - Testes: `src/lib/kiesse/native-mirror.test.ts` e `src/app/api/kiesse/mirror/route.test.ts` (**16/16 PASS** em Vitest + `tsc --noEmit` limpo).
- **Correcção aplicada na `mbanji.ao` (`bc-cms`, commit local `d2d3e97`):**
  - Backups criados: `.bak-20261221-handoff-sync` de `KiesseMessageMirror.php` e `KiesseCommercialHandoffService.php`.
  - `KiesseMessageMirror::handoffState()`: enfileira `handoff_state` no `kiesse_crm_mirror_outbox` (fail-safe, idempotente por `operation_id`).
  - `KiesseCommercialHandoffService::escalate()`: chama `KiesseMessageMirror::handoffState()` imediatamente após `KiesseHandoffService::setPaused()`.
  - Testes: `php -l` limpo + **11/11 PASS** em testes isolados com `DB::rollBack()` (sem envios reais).
- **Reconciliação do registo piloto no CRM:** a linha `channel = clientes` da conversa piloto em `kiesse_channel_handoffs` foi reconciliada para reflectir o estado real das `04:24:08 WAT` (`paused = true`, `operation_id = d5e7136f-a2d2-47d3-a92d-3f07c8c77db5`, `sync_status = confirmed`), sem tocar em `parceiros` nem disparar qualquer mensagem.

#### 4. Integridade pós-intervenção
- Zero mensagens artificiais ou reais disparadas; zero repetições de decisões `#1000129` / `#1000130`; P3 mantém-se OFF (`whatsapp_config = 0`) e `0/8` automações activas.
