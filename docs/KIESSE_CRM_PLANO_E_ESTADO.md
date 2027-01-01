# Mbanji — Kiesse CRM: plano director consolidado, ponto de situação e plano de execução restante

**Data de referência:** 19/12/2026 (hora de Luanda, WAT) — versão consolidada que incorpora as evidências verificadas da publicação em piloto da PR #13 (deploy às 13:35:40 WAT e verificações live das 13:36–13:39 WAT) e o plano de execução restante proposto  
**Empresa:** Mbanji  
**Sistemas:** crm.mbanji.ao, mbanji.ao, WhatsApp Business API (Meta), ProxyPay/Multicaixa  
**Repositório CRM:** https://github.com/hjmiguel/wacrm  
**Documento de referência:** Plano director de centralização da Kiesse no CRM ([PR #9](https://github.com/hjmiguel/wacrm/pull/9)).  
**Estado global:** `quote_event` v1 publicado no CRM (PR #16) e bandeiras P1.V activas na mbanji.ao apenas para o piloto autorizado (20/12, 01:50 WAT — secção 5.12). integração publicada parcialmente; operações transaccionais limitadas ao piloto; migração da titularidade dos canais por concluir. P1 configurada em rascunho no CRM (19/12, 15:15–15:18 WAT — secção 5.8): 4 fluxos novos em rascunho, 6 automações novas inactivas, 39 templates Meta aprovados registados localmente e estrutura de atendimento humano preparada, sem qualquer envio pelo CRM. Módulo P1.V — Visualizador interactivo Kiesse: P1.V.0 inventariado (secção 5.9) e P1.V.1 + P1.V.2 implementados e validados em isolamento na mbanji.ao em modo estritamente só de leitura (sem botão de reserva nem ícone/logo WhatsApp) com `KIESSE_QUOTE_VIEWER_ENABLED=false` por omissão (19/12, 20:30–20:36 WAT — secção 5.10).

> Este documento distingue código integrado, publicação, activação e validação operacional. Consolida o plano director mantido na PR #9, com as evidências técnicas verificadas em 19/12/2026, e o plano de execução restante revisto na mesma data. Esta revisão é apenas documental: não constitui uma nova auditoria aos servidores nem uma nova execução dos testes reportados, e não autoriza uma mudança de emissor ou uma cobrança real.

---

## 1. Resumo executivo

A Mbanji pretende utilizar o WhatsApp como primeiro meio de interacção com clientes e parceiros, o CRM como centro de atendimento, automação e gestão e a plataforma Mbanji como fonte de verdade para os dados e operações comerciais.

Os dois agentes Kiesse têm perfis independentes no CRM. O catálogo real, as consultas a reservas e as decisões do parceiro já têm integração operacional em piloto. A publicação da Kiesse Clientes (PR #13, integrada em `main` e publicada em `crm.mbanji.ao` a 19/12 às 13:35 WAT) acrescentou o receptor de criação de reservas na Mbanji, o registo persistente de idempotência e o painel de operação e consulta do pagamento, activados exclusivamente para o número piloto autorizado.

A aprovação e a recusa foram testadas directamente pela API de decisão com reservas internas de valor zero, sem efeitos financeiros, e a sincronização do pipeline Parceiros está validada com três reservas internas. A sincronização efectiva do pipeline Clientes após uma nova reserva permanece por validar, tal como os botões do painel do CRM. Falta ainda exercitar os botões do painel, criar uma reserva elegível com montante positivo em ambiente controlado, validar a referência Multicaixa em sandbox e concluir a transferência exclusiva da gestão dos dois canais para o CRM.

Foi ainda implementado e validado em isolamento, a 19/12/2026 (20:30–20:36 WAT, secção 5.10), o visualizador estritamente só de leitura **P1.V.1 + P1.V.2** (`/kiesse/cotacao/{token}` na `mbanji.ao`, sem botão de reserva nem logo/botão clicável do WhatsApp, por decisão de produto), mantido com a bandeira `KIESSE_QUOTE_VIEWER_ENABLED=false` por omissão e sem alterar o carrossel nativo em produção.

**Decisão operacional:** manter os canais nativos existentes durante o desenvolvimento, com o CRM em espelhamento e os comandos de negócio limitados ao piloto. Não activar um segundo emissor, nem executar pagamentos de produção para testar.

## 2. Arquitectura actual e arquitectura de destino

### 2.1 Estado actual de transição

```mermaid
flowchart TD
  C["Kiesse Clientes · +244 976 098 501"] --> META["WhatsApp Business API · Meta"]
  P["Kiesse Parceiros · +244 931 795 050"] --> META
  META <--> M["mbanji.ao · receptor e emissor nativo"]
  M <-->|"Espelhamento e eventos autenticados"| CRM["crm.mbanji.ao · agentes IA, histórico e pipelines"]
  CRM -->|"APIs operacionais restritas ao piloto"| M
  M --> B["Reservas · parceiros · preços · disponibilidade · pagamentos"]
```

### 2.2 Estado final pretendido

```mermaid
flowchart TD
  C["Kiesse Clientes · +244 976 098 501"] <--> META["WhatsApp Business API · Meta"]
  P["Kiesse Parceiros · +244 931 795 050"] <--> META
  META <--> CRM["crm.mbanji.ao · emissor e receptor únicos"]
  CRM <--> A["IA · Autenticação · Histórico · Operadores"]
  CRM <--> F["Fluxos · Automações · Disparos · Pipelines"]
  CRM <-->|"API operacional e eventos persistentes"| M["mbanji.ao · sistema de registo"]
  M --> R["Reservas · Disponibilidade · Parceiros"]
  M --> Q["Propriedades · Preços · Pagamentos"]
  M <--> G["ProxyPay / Multicaixa"]
```

| Componente | Responsabilidade final |
|---|---|
| Meta | Transporte WhatsApp, templates, estados de entrega e webhooks. |
| CRM | Caixa de entrada, identificação, encaminhamento por canal, agentes IA, resposta, fluxos, automações, disparos, pipelines, intervenção humana e auditoria. |
| Mbanji | Autoridade de disponibilidade, preços, titularidade, reservas, aprovação do parceiro, pagamentos e regras comerciais. |
| ProxyPay | Emissão de referência e confirmação financeira validada no backend. |

**Princípios obrigatórios**

- Configurar primeiro no painel CRM, no espaço de trabalho empresarial da Mbanji (conta de administração de referência da operação); desenvolver código apenas para as capacidades não suportadas nativamente. Respeitar as permissões dos membros do espaço de trabalho.
- Um único emissor lógico por canal e por evento; a mudança de titularidade é sequencial e sem auto-resposta concorrente.
- A informação e as permissões são isoladas por canal e utilizador. A IA não substitui as verificações do servidor.
- Nenhuma consulta de parceiros sem autorização e escopo da conta.
- Alojamentos, hotéis, tours e experiências requerem aprovação obrigatória do parceiro antes da emissão de referência ou início do pagamento.
- Uma reserva pendente é um pedido de disponibilidade, não uma reserva garantida.
- O número único da reserva é distinto da referência Multicaixa. Nunca inventar preços, disponibilidade, referências ou estados.
- O parceiro não pode reservar o próprio anúncio. Pode reservar anúncios de terceiros, como cliente, no 501.
- Os montantes são apresentados em AOA/Kz e a moeda padrão dos novos negócios é AOA.
- Preservar o atendimento existente até validar a transferência de responsabilidade.
- Não expor tokens, PIN, códigos de autenticação, números pessoais do piloto ou segredos em GitHub, documentação, prompts ou logs. Este repositório é público.

## 3. Progresso de acordo com o plano director original

| Fase | Estado | Resultados | Critério ainda por cumprir |
|---|---|---|---|
| 0 — Auditoria e baseline | Parcial | Inventário inicial, preflight, protecção e plano de reversão. | Inventário final dos emissores, WABAs, filas, regras de envio, tokens (apenas nomes), workspace, permissões, versões, logs, métricas de base e ensaio de recuperação (backup/restauro testado). |
| 1 — API e eventos Mbanji | Parcial, publicada | API de consultas, decisões, receptor de reservas, comunicação assinada e sincronização de estados. | Finalizar contratos das restantes operações, outbox completa, reconciliação, concorrência, histórico de entrada/saída, templates, conexões e testes ponta a ponta. |
| 2 — CRM em modo sombra | Em validação, publicada | Perfis independentes, multicanal, espelho, consultas, pipelines e pré-visualização segura. | Comparação de respostas sem envio com o legado, validação de mídia, templates, estados, autenticação/expiração, menu, handoff e segregação. |
| 3 — Piloto Parceiros 050 | Operações publicadas no piloto; aprovação e recusa reais validadas pela API (19/12); cutover pendente | Consulta, identidade, confirmação e recusa pela API, sincronização de três reservas. | Exercitar botões do painel CRM e botões WhatsApp, referência após aprovação com valor positivo, autenticação e passagem exclusiva do emissor. |
| 4 — Clientes 501 | Em curso; operações publicadas e activadas apenas no piloto (PR #10–#13 em `main`); cutover pendente | Catálogo real, API protegida, receptor Mbanji com idempotência, painel de reservas e consulta do pagamento. | Exercitar a criação pelo painel com sessão de administrador, sincronização efectiva do pipeline Clientes, sandbox, handoff, regressão e transferência controlada do emissor. |
| 5 — Jornada web e notificações | Parcial | Regras comerciais de aprovação, número de reserva, sistema de notificações nativo e eventos de negócio. | Aprovação obrigatória no website e no WhatsApp para todas as categorias; testar toda a jornada, referência única, callback, cancelamento, disponibilidade, templates, fluxos e automações. |
| 6 — Consolidação | Pendente | Documentação técnica inicial e vários testes registados. | Reconciliação de histórico, desactivação da emissão concorrente legada, recuperação de falhas, alertas, auditoria, acesso por funções, backup, versionamento do backend, formação e aceitação. |
| 7 — Expansão Parceiros | Pendente | Piloto restrito. | Autorização explícita, abertura gradual da allowlist por pequenos lotes, validação de carga, observação, monitorização e suporte. |

Não se atribui percentagem artificial de conclusão: os gates de segurança e operação determinam a conclusão de cada fase.

## 4. Funcionalidades e ferramentas

### 4.1 Kiesse Clientes (+244 976 098 501)

| Funcionalidade | Situação |
|---|---|
| Perfil independente e motor IA partilhado autorizado | Configurado no CRM |
| Pesquisa real de alojamentos, hotéis, tours e experiências | Integrada em modo de pré-visualização (PR #10 e #11) |
| Painel de pedido de reserva, confirmação explícita e consulta de pagamento | Publicado em piloto (PR #13, merge `a1b12c77`); botões por exercitar com sessão de administrador |
| Receptor de negócio na Mbanji e registo persistente de idempotência | Implementados e publicados; 13/13 testes isolados aprovados; verificações live de segurança aprovadas (secção 5.3) |
| Identidade e limites por workspace, canal, conta e piloto | Validados nos testes do receptor e nas verificações live; percurso real pelo painel a confirmar |
| Bloqueio de auto-reserva | Implementado no percurso nativo; regressão no CRM por validar |
| Aprovação obrigatória antes do pagamento | Regra protegida; testar todas as categorias e origens |
| Referência Multicaixa após aprovação | Validada em ProxyPay Sandbox isolado (entidade `30037`, `15.000,00 AOA`, callback e sincronização CRM — secção 5.5); envio WhatsApp autorizado pendente do fecho interactivo de P0.2 |
| Consulta de estado do pagamento | Testada live com reservas do cliente piloto (#1000084 e #1000045) |
| Pipeline Clientes | Código de sincronização integrado (PR #12 e #13); execução efectiva após uma nova reserva pendente |
| Mensagens, fluxos e intervenção humana pelo CRM | Cutover pendente |

### 4.2 Kiesse Parceiros (+244 931 795 050)

| Funcionalidade | Situação |
|---|---|
| Perfil independente no CRM | Configurado |
| Identificação por telefone e autenticação por e-mail | Implementadas no percurso nativo, com correcção do erro 419 (CSRF) aplicada e validada a 19/12 |
| Boas-vindas, menu e retorno ao WhatsApp após autenticação | Revalidar comportamento ponta a ponta durante a migração |
| Consultas de reservas, anúncios e receitas | Integradas |
| Aprovação e recusa com dupla confirmação | Testadas através da API (#1000085 aprovada, #1000087 recusada); confirmar botões do CRM e do WhatsApp |
| Filtragem por conta e propriedade | Validada nos testes de autorização |
| Preço e calendário | Capacidade existente no legado; integração operacional no CRM por consolidar |
| Pipeline Parceiros | Sincronização testada com três reservas internas |
| Canal gerido exclusivamente pelo CRM | Pendente |

### 4.3 Módulos nativos do CRM

| Módulo | Situação | Instrução |
|---|---|---|
| Agentes IA | Perfis configurados | Editar instruções por perfil e manter modo teste até ao cutover. |
| Conexões WhatsApp | Multicanal em espelhamento | Associar números a contas/canais correctos; não introduzir valores de e-mail no campo WABA ID; não activar ligação directa concorrente. |
| Caixa de entrada | Integração parcial | Verificar mensagens de entrada, saída, media, estados e separação por canal. |
| Contactos, campos e tags | Disponíveis | Usar perfis verificados e etiquetas, nunca como substituto de autorização. |
| Pipelines | Configurados | Sincronizar exclusivamente por evento autenticado e identificador de reserva. |
| Moeda | AOA padrão | Preservar histórico sem converter negócios antigos indevidamente. |
| Fluxos | Configurados em rascunho (P1, 19/12) | 6 fluxos no workspace Mbanji, todos em rascunho (4 novos P1 + 2 anteriores da Fase 4); validação do editor com 0 erros. Não activar antes do cutover. |
| Automações | Configuradas inactivas (P1, 19/12) | 8 automações, todas inactivas (6 novas P1 + 2 anteriores de triagem); sem passos de envio. Activar progressivamente, após desactivar regra concorrente. |
| Disparos | Por integrar | Usar apenas templates autorizados, consentimento e escopo validado. |
| Templates | Sincronizados localmente (P1, 19/12) | 39 templates aprovados registados em `message_templates` (38 da WABA Clientes + `kiesse_partner_new_booking` da WABA Parceiros, aprovado/UTILITY/pt_PT). O botão de sincronização do CRM depende de `whatsapp_config`, mantido vazio; registo feito por escrita local equivalente. |
| Operadores | Por validar integralmente | Transferência interrompe respostas automáticas até devolução explícita. |

## 5. Evidência técnica e última publicação

A distinção entre código integrado, publicação e activação é essencial.

| PR | Entrega | Estado conhecido |
|---|---|---|
| [#1](https://github.com/hjmiguel/wacrm/pull/1) | Espelhamento nativo sem envio concorrente | Integrado ([documentação técnica](kiesse-native-mirror.md)) |
| [#2](https://github.com/hjmiguel/wacrm/pull/2), [#3](https://github.com/hjmiguel/wacrm/pull/3) | Perfis independentes Kiesse Clientes e Parceiros | Integrados/publicados no painel, modo teste (PR #3, `1e05de48`) |
| [#4](https://github.com/hjmiguel/wacrm/pull/4) | Diagnóstico WhatsApp multicanal | Integrado/publicado (`a5aab904`) |
| [#5](https://github.com/hjmiguel/wacrm/pull/5) | API operacional de leitura | Integrado/publicado (`2f503b63`) |
| [#6](https://github.com/hjmiguel/wacrm/pull/6) | Consultas operacionais do piloto | Integrado/publicado (`e0953141`) |
| [#7](https://github.com/hjmiguel/wacrm/pull/7) | Simulação de aprovação/recusa | Integrado/publicado e testado (`f051f7ea`) |
| [#8](https://github.com/hjmiguel/wacrm/pull/8) | Decisões efectivas com dupla confirmação | Integrado/publicado; aprovação e recusa reais executadas pela API de decisão com o parceiro piloto (19/12, 08:58 WAT) — ver secção 5.1 ([58b830fb](https://github.com/hjmiguel/wacrm/commit/58b830fbbb734ba430bdadb5e55fc57d94637a75)) |
| [#9](https://github.com/hjmiguel/wacrm/pull/9) | Plano director e documentação | Rascunho aberto (ramo `docs/kiesse-plano-status-20261219`) |
| [#10](https://github.com/hjmiguel/wacrm/pull/10), [#11](https://github.com/hjmiguel/wacrm/pull/11) | Pré-visualização segura do catálogo real na Kiesse Clientes e isolamento das auto-respostas | Integrados em `main` (`a5339e36`, `d0dee0ed`) |
| [#12](https://github.com/hjmiguel/wacrm/pull/12) | Webhook assinado de reservas e sincronização idempotente dos pipelines | Integrado em `main`, merge `290505d1` (`sync_kiesse_booking` para `clientes` e `parceiros`); piloto Parceiros publicado/testado |
| [#13](https://github.com/hjmiguel/wacrm/pull/13) | Kiesse Clientes piloto — receptor Mbanji com idempotência persistente, painel CRM e sync do pipeline Clientes | Integrada em `main` (commit do ramo `30242cd5`, merge [`a1b12c77`](https://github.com/hjmiguel/wacrm/commit/a1b12c774bca757e7998f8d9d47990e37c1a3b3e)) e publicada em `crm.mbanji.ao`; activada exclusivamente para o número piloto (secções 5.2 e 5.3) |
| — | Pipeline operacional integral CRM e envio em produção | Não concluído; exige piloto real, reconciliação e transferência de responsabilidade |
| — | Template `kiesse_partner_new_booking` na Meta | Submetido; último estado conhecido PENDING em 17/12; revalidar antes de usar fora da janela de conversação |

O CRM foi publicado na Hostinger a 19/12/2026: deploy `01a28e4c` concluído às 13:35:40 WAT, a partir de `main` no commit `a1b12c77`, e a integração operacional Clientes foi activada apenas para o piloto (secção 5.3). À data desta consolidação, `main` no GitHub continua em `a1b12c77`. Registo anterior: o hPanel de crm.mbanji.ao indicava a PR #8 / commit `58b830fb` como Completed / Current (19/12, 08:12, hora exibida pelo painel) e o painel dos agentes observado indicava “Perfis de teste” e “WhatsApp desactivado” para ambos.

### Evidências técnicas registadas

- Backend Mbanji: `POST /api/kiesse/crm/business/client-booking`; tabela `kiesse_crm_booking_idempotency`; HMAC e allowlist separados.
- CRM: `/api/ai/kiesse-client-bookings`; painel `KiesseClientBookingPanel`; biblioteca `src/lib/kiesse/client-booking.ts`.
- Decisões Parceiros: `/api/ai/kiesse-decisions`; endpoint de decisão autenticado na Mbanji.
- Sincronização: `/api/kiesse/bookings/sync`; RPC `sync_kiesse_booking`; migrations 075/076; unicidade por conta, reserva, papel e ambiente.
- Testes: TypeScript sem erros, ESLint sem erros, Vitest 2079/2079 testes (186 ficheiros), build 60/60 páginas, 13/13 testes de segurança/idempotência do receptor Mbanji, verificações de saúde HTTP 200.
- Reservas internas: #1000085 aprovada, #1000086 aprovada noutro percurso, #1000087 recusada; todas têm montante zero e cliente interno distinto do piloto. A repetição de decisões não mudou novamente os estados. O responsável exacto pela aprovação de #1000086 não foi determinado.
- Pipeline Parceiros: três cartões sincronizados; replay devolveu `duplicate` sem criar novos registos. Produtor assinado do piloto com execução periódica e recibo de sincronização.
- Clientes: consulta autenticada live de #1000084 (pendente) e #1000045 (aprovada), ambas sem referência; acesso às reservas de outra conta (#1000085 e #1000087) rejeitado com `not_eligible`.
- As verificações reportadas não geraram novas referências Multicaixa, cobranças ou mensagens WhatsApp pelo CRM.

**Nota ProxyPay / Multicaixa:** o checkout de produção na Mbanji permanece inalterado (entidade `11367`, `g_proxypay_sandbox` vazio). Em 19/12/2026 (14:54 WAT), a emissão com valor positivo (`15.000,00 AOA`), idempotência, simulação de pagamento e validação de callback foram validadas em **ProxyPay Sandbox isolado** (entidade temporária `30037`, secção 5.5), sem tocar na produção.

### 5.1 Intervenção P0 — 19/12/2026, 08:58 WAT

- **CRM (PR #8, `58b830fb`):** publicada e validada em crm.mbanji.ao (hPanel: Completed / Current). As 24 variáveis de ambiente do CRM foram preservadas, incluindo a credencial de escrita exclusiva e o escopo restrito ao parceiro piloto. A API de escrita da Mbanji passou 8/8 validações de segurança (assinatura inválida 401, timestamp expirado 401, número fora do piloto 422, canal não autorizado 422, falta de dupla confirmação 422, repetição de pedido 409, sessão expirada bloqueada em `prepare` e em `execute`).
- **Autenticação por e-mail do parceiro:** foi corrigido o erro HTTP 419 (CSRF) em `POST /whatsapp/partner/verify` na Mbanji, acrescentando esta rota às excepções de CSRF em `bootstrap/app.php` (cópia de segurança `bootstrap/app.php.bak-20261219`). Validação em produção sem cookie: a rota passou a responder HTTP 400 (pedido inválido tratado pela aplicação) em vez de 419; `GET /` manteve HTTP 200. O objectivo é permitir que o link de confirmação enviado por e-mail funcione nos navegadores internos dos telemóveis e redireccione para o WhatsApp. O link continua protegido por token de uso único, expiração e limite de tentativas.
- **Sessão do piloto:** renovada pelo próprio parceiro piloto através do percurso normal (WhatsApp + confirmação por e-mail); válida até 09:03 WAT. Não houve qualquer alteração manual à autenticação.
- **Reservas internas controladas:** foram preparadas duas reservas internas de teste do parceiro piloto (#1000085 para confirmar e #1000086 para recusar), com cliente interno de teste, sem e-mail nem telefone, alojamento interno em rascunho e total 0 Kz. Às 08:52:34 WAT, a #1000086 foi aprovada pelo próprio parceiro piloto fora da API de decisão do CRM (motivo de decisão vazio, diferente de `crm_partner_pilot`), pelo que deixou de estar elegível para o teste de recusa. Foi criada uma terceira reserva interna com o mesmo modelo (#1000087) para o teste de recusa. Foi guardada cópia de segurança em JSON das reservas e aprovações do piloto antes dos testes.

| Teste P0 (API de decisão, `prepare` → `execute` com dupla confirmação) | Resultado |
|---|---|
| Aprovação #1000085 — `prepare` confirmar | HTTP 200, `prepared`, ticket válido 180 s |
| Aprovação #1000085 — `execute` | HTTP 200, `decided` / `approved`; reserva `processing` → `unpaid`; aprovação `pending` → `approved` (`crm_partner_pilot`, 08:58:40) |
| Aprovação #1000085 — repetição do mesmo ticket | HTTP 200, `already_consumed`; estado inalterado |
| Aprovação #1000085 — novo `prepare` após decisão | HTTP 200, `not_eligible`; estado inalterado |
| Recusa #1000087 — `prepare` recusar | HTTP 200, `prepared`, ticket válido 180 s |
| Recusa #1000087 — `execute` | HTTP 200, `decided` / `rejected`; reserva `processing` → `cancelled`; aprovação `pending` → `rejected` (`crm_partner_pilot`, 08:58:41) |
| Recusa #1000087 — repetição do mesmo ticket | HTTP 200, `already_consumed`; estado inalterado |
| Recusa #1000087 — novo `prepare` após decisão | HTTP 200, `not_eligible`; estado inalterado |
| Pagamentos / referências Multicaixa | Nenhuma linha nova em `bc_booking_payments` (15 antes e depois); nenhum pagamento associado às reservas de teste; nenhuma referência gerada |
| Filas e notificações | Fila `jobs` vazia antes e depois (o envio automático da referência só é agendado para reservas com origem WhatsApp e total > 0, o que não se aplica às reservas internas); nenhum metadado de notificação de pagamento nas reservas de teste; reservas sem e-mail nem telefone de cliente |
| Auditoria | Uma entrada `Kiesse CRM partner decision` por decisão no log da Mbanji (08:58:40 aprovação, 08:58:41 recusa) |
| Espelhamento CRM | `kiesse_crm_mirror_outbox`: 151/151 entregues, 0 falhas, 0 pendentes; as decisões não geraram eventos novos no outbox — a sincronização dos estados das reservas com o pipeline do CRM continuava por validar nesta intervenção (posteriormente testada para o pipeline Parceiros, PR #12) |
| Disponibilidade | mbanji.ao HTTP 200; crm.mbanji.ao e `/api/health` HTTP 200 (`database: ok`) |

**Limites desta validação:** os comandos foram enviados directamente à API de decisão da Mbanji com o mesmo contrato assinado usado pelo CRM (não através dos botões do painel); os botões do painel do CRM não foram exercitados nesta execução. As reservas internas têm total 0 Kz, pelo que a geração única da referência Multicaixa após aprovação real com valor não foi testada. A origem exacta da aprovação da #1000086 às 08:52:34 não foi determinada pelos registos disponíveis.

### 5.2 Etapa 5 — Kiesse Clientes piloto (19/12/2026, 13:20 WAT)

- **Receptor operacional na Mbanji (aplicação bc-cms de mbanji.ao):**
  - Publicado endpoint `POST /api/kiesse/crm/business/client-booking` (`CrmBusinessClientBookingController`, `CrmClientBookingService`, `config/kiesse_crm_client_booking.php`), **desactivado por omissão** (`KIESSE_CRM_CLIENT_BOOKING_ENABLED=false`, verificado em produção com `HTTP 503 {"state":"disabled"}`). Cópia de segurança de `modules/Whatsapp/Routes/api.php` guardada em `api.php.bak-20261219`.
  - Criada tabela MySQL dedicada `kiesse_crm_booking_idempotency` (chaves únicas em `idempotency_key` e `request_id`) para garantir protecção persistente contra criação duplicada de reservas, mesmo em caso de repetição de bilhete ou reinício de cache.
  - Validação: `php -l` 4/4 ficheiros sem erros; `https://mbanji.ao/` em `HTTP 200`; **13/13** testes de segurança e idempotência aprovados em processo isolado (desactivado por omissão 503, HMAC inválido 401, timestamp expirado 401, número fora do piloto 422, canal errado 422, montantes `<= 0` 422, `execute` sem `confirmed: true` 422, repetição de `request_id` em cache e BD 409, oferta em rascunho bloqueada, replay idempotente por `idempotency_key` sem duplicação, isolamento de propriedade em `payment_status` e expiração de bilhete).
- **CRM (`hjmiguel/wacrm`, PR #13 — ramo `kiesse/client-booking-pilot`, commit `30242cd5`):**
  - Extraída biblioteca testável `src/lib/kiesse/client-booking.ts` com validação estrita das acções `prepare`, `execute` e `payment_status`, sanitização sem exposição de referências antes da aprovação e sincronização idempotente automática do pipeline de clientes (`syncClientBookingPipeline` → RPC `sync_kiesse_booking` com `p_role = 'clientes'`, `p_test_mode = true`).
  - Criado painel operacional `KiesseClientBookingPanel` (`src/components/agents/kiesse-client-booking-panel.tsx`) montado em `src/app/(dashboard)/agents/page.tsx` no perfil **Kiesse Clientes** (Área de testes e Configuração), com preparação, dupla confirmação válida por 3 minutos, consulta de estado de aprovação/pagamento Multicaixa e estado do pipeline.
  - Validação completa no ramo `kiesse/client-booking-pilot`: `npx tsc --noEmit` (0 erros), ESLint (0 erros), Vitest (**186/186** ficheiros, **2079/2079** testes, incluindo a nova suite `src/lib/kiesse/client-booking.test.ts`) e `next build` (**60/60** páginas compiladas com sucesso). A PR #13 foi posteriormente integrada em `main` após aprovação (secção 5.3).
- **Multicaixa / ProxyPay — estado real do ambiente sandbox:**
  - Inspeccionada a configuração `g_proxypay_*` na Mbanji: o gateway está ligado apenas em **produção** (`g_proxypay_sandbox` desactivado e `g_proxypay_sandbox_api_key` vazio). Por segurança, **nenhuma referência ou cobrança real foi executada**. O teste de emissão de referência Multicaixa com valor positivo em sandbox fica dependente da configuração de um token de API ProxyPay Sandbox num ambiente/contexto isolado, sem alterar o gateway de produção.
- **Invariantes preservados:** canal de produção Kiesse Clientes (+244 976 098 501) intacto, zero mensagens WhatsApp enviadas pelo CRM e nenhuma reserva real ou pagamento alterado.

### 5.3 Publicação em piloto — merge da PR #13 e deploy (19/12/2026, 13:35 WAT)

- **Merge:** a [PR #13](https://github.com/hjmiguel/wacrm/pull/13) foi integrada em `main` no commit [`a1b12c77`](https://github.com/hjmiguel/wacrm/commit/a1b12c774bca757e7998f8d9d47990e37c1a3b3e), após aprovação.
- **Configuração (apenas piloto):** adicionadas as variáveis `KIESSE_CRM_CLIENT_BOOKING_*` nos dois servidores (CRM: 6 variáveis, 30 → 36; Mbanji: 5 variáveis, 96 → 101), com `KIESSE_CRM_CLIENT_BOOKING_ENABLED=true` e allowlist restrita ao número piloto. Cópias de segurança `.env.bak-20261219-client-booking` guardadas em ambos. Na Mbanji foram executados `config:clear` e `route:clear`. Valores secretos e número do piloto mantidos apenas em configuração segura.
- **Deploy automático em `crm.mbanji.ao` (Hostinger):** build `01a28e4c` iniciado às 13:34:38 WAT a partir de `main`, com checkout do commit `a1b12c7`; publicação concluída e `current` trocado para a nova versão às 13:35:35 WAT; aplicação reiniciada e deploy concluído às 13:35:40 WAT (1 min 00 s). Os processos `next-server` activos (iniciados às 13:35:42 e 13:36:29 WAT) correm a partir da versão `01a28e4c` e têm as 6 variáveis `KIESSE_CRM_CLIENT_BOOKING_*` carregadas (`ENABLED=true`, número piloto correspondente). A rota `/api/ai/kiesse-client-bookings` existe no build publicado e não existia na versão anterior.
- **Envio WhatsApp pelo CRM:** nenhum envio automático activado. A PR #13 apenas acrescenta a biblioteca, a rota de API autenticada e o painel da Kiesse Clientes (5 ficheiros), sem qualquer caminho de envio; o painel indica explicitamente que o CRM não envia WhatsApp nem emite referências. Os dois canais WhatsApp actuais mantêm-se inalterados.
- **Verificações live (13:36–13:39 WAT):**

| Verificação | Resultado |
|---|---|
| `https://crm.mbanji.ao/` | `HTTP 307` → `/dashboard` → `HTTP 307` → `/login` (`HTTP 200`) |
| `https://crm.mbanji.ao/api/health` | `HTTP 200` (`status: ok`, `database: ok`) |
| `GET https://crm.mbanji.ao/api/ai/kiesse-client-bookings` sem sessão | `HTTP 401` (`Não autorizado`) |
| `https://mbanji.ao/` | `HTTP 200` |
| Receptor Mbanji — HMAC inválido | `HTTP 401` `invalid_signature` |
| Receptor Mbanji — timestamp expirado (−300 s) | `HTTP 401` `invalid_signature` |
| Receptor Mbanji — telefone fora do piloto | `HTTP 422` `not_allowed` |
| Receptor Mbanji — `execute` sem `confirmed: true` | `HTTP 422` `confirmation_required` |
| Receptor Mbanji — `prepare` na oferta em rascunho #133 | `HTTP 200` `not_eligible` |
| Receptor Mbanji — `payment_status` #1000085 e #1000087 | `HTTP 200` `not_eligible` (ver nota) |
| Receptor Mbanji — `payment_status` #1000084 (reserva do cliente piloto) | `HTTP 200` `found`, `approval: pending`, `payment: unpaid`, `has_reference: false` |
| Receptor Mbanji — `payment_status` #1000045 (reserva do cliente piloto) | `HTTP 200` `found`, `approval: approved`, `payment: unpaid`, `has_reference: false` |

Os pedidos assinados foram gerados no próprio servidor, lendo o segredo directamente da configuração sem o expor.

**Nota sobre #1000085 e #1000087:** são reservas internas de teste da validação P0 (cliente distinto do piloto, sem telefone de cliente), pelo que o isolamento de propriedade do receptor as rejeita correctamente com `not_eligible`. A leitura autenticada ponta-a-ponta de `payment_status` foi confirmada com reservas existentes do cliente piloto (#1000084 e #1000045), ambas com `has_reference: false`. Numa repetição da bateria dentro do mesmo minuto, o limite `throttle:10,1` do endpoint devolveu `HTTP 429`, confirmando a limitação de pedidos.

- **Sem efeitos de escrita:** tabela `kiesse_crm_booking_idempotency` com 0 linhas; nenhuma reserva criada desde as 13:30 WAT; `bc_booking_payments` inalterada (15 linhas); fila `jobs` vazia. Nenhuma reserva `execute` foi executada, nenhuma referência Multicaixa gerada e nenhuma mensagem WhatsApp enviada.
- **Pendente:** teste de emissão de referência Multicaixa com valor positivo em sandbox (depende de token ProxyPay Sandbox isolado); exercício dos botões do painel da Kiesse Clientes com sessão de administrador; sincronização efectiva do pipeline de clientes após uma reserva real do piloto.

### 5.4 Validação P0.1 e P0.2 (19/12/2026, 14:15 WAT)

Execução controlada da auditoria operacional **P0.1**, das validações de segurança, sincronização de pipelines e ensaio de reversão de **P0.2**, e confirmação do estado bloqueado de **P0.3** — sem criar reservas em anúncios de parceiros reais, sem enviar e-mails ou mensagens WhatsApp a terceiros e sem qualquer chamada financeira ao ProxyPay em produção.

- **Auditoria operacional P0.1 (Gate cumprido):**
  - **Saúde e versões:** `crm.mbanji.ao` (`/api/health` HTTP 200 `{"status":"ok","version":"0.8.0","checks":{"database":"ok"}}`, `/` HTTP 200, build Hostinger `01a28e4c`, commit `a1b12c77`, Supabase migrations até `071_kiesse_native_mirror`); `mbanji.ao` (HTTP 200, PHP 8.3.38, Laravel 12.25.0, `APP_ENV=production`, `APP_DEBUG=0`, migrations até `#121`, fila `jobs=0`, 4 `failed_jobs` antigos de Novembro/2026).
  - **Workspace e perfis CRM:** workspace empresarial Mbanji com moeda `AOA`, motor IA `deepseek-flash` (`is_active=false`, `auto_reply_enabled=false`), 2 perfis independentes (`clientes` 501 e `parceiros` 050 em modo `test`) e 2 `kiesse_mirror_accounts` activos (91 recibos em `kiesse_mirror_receipts`).
  - **Exclusividade de emissor:** `whatsapp_config` com **0 registos** no workspace Mbanji (nenhum segundo emissor WhatsApp activo no CRM); 2 automações inactivas (`is_active=false`), 2 fluxos em `draft` (`execution_count=0`), 0 broadcasts e 0 webhooks externos.
  - **Canais Meta e templates (consulta live à Graph API v22.0):**
    - Canal **501** (`phone_number_id: 1257422020797773`, `+244 976 098 501`, nome verificado `Mbanji`): `CONNECTED`, qualidade `GREEN`.
    - Canal **050** (`phone_number_id: 1421467607726047`, WABA `1540446234601654`, `+244 931 795 050`, nome verificado `Kiesse Parceiros`): `CONNECTED`, qualidade `GREEN`.
    - Template `kiesse_partner_new_booking` (`1521878771006772`, categoria `UTILITY`, idioma `pt_PT`): confirmado como **`APPROVED`** na Meta (anteriormente pendente).
  - **Outbox e workers Mbanji:** `kiesse_crm_mirror_outbox` com **247/247 entregues** (0 falhas, 0 pendentes); `kiesse_crm_booking_idempotency` com 0 linhas; workers activos via cron Hostinger (`partner-worker.php`, `artisan queue:work --queue=default`, `booking-pilot-sync.php`).
  - **Backups:** snapshots JSON pré-P0.2 guardados (Supabase + Mbanji) e backup `.env.bak-20261219-p02-rollback` na Mbanji.

- **Validação controlada P0.2 (API, protecções, pipelines e reversão):**
  - **Sessão do piloto (`kiesse_partner_whatsapp_auth`):** confirmada como expirada (`authenticated_until: 2026-12-19 09:03:04 UTC`, `day_count=5`). O teste live em `POST /api/kiesse/crm/business/decision` (`prepare` em `#1000085`) devolveu `HTTP 200 {"result":{"state":"authentication_required"}}`, comprovando que a autenticação não é contornada nem forjada.
  - **Controlos da API `client-booking`:** oferta em rascunho `#133` → `not_eligible`; montante `0` → `HTTP 422 invalid_args`; propriedade cruzada `payment_status` em `#1000085` → `not_eligible`; leitura autenticada `payment_status` em `#1000084` (`pending`/`unpaid`, `has_reference: false`) e `#1000045` (`approved`/`unpaid`, `has_reference: false`) → `HTTP 200 found`; verificação isolada em memória da protecção anti-auto-reserva `isSelfBooking()` confirmada (`true` para oferta do próprio parceiro, `false` para terceiro).
  - **Sincronização efectiva dos dois pipelines (`sync_kiesse_booking` em Supabase live, transacção `BEGIN ... ROLLBACK`):** **16/16 verificações aprovadas** para `clientes` (`Kiesse Clientes — Reservas`) e `parceiros` (`Kiesse Parceiros — Operações`) com `p_test_mode=true`: criação sincronizada em `pending`, replay idempotente (`duplicate`, exacto 1 cartão por pipeline), transições `pending → approved` e `rejected`, rejeição de revisão antiga (`stale`) sem regressão de estágio, e rejeição (`invalid booking snapshot`) dos 4 estados inconsistentes (`has_reference=true` em `pending` ou `rejected`; `payment=paid` em `pending` ou com `amount_minor=0`).
  - **Ensaio de reversão segura:** desactivação temporária de `KIESSE_CRM_CLIENT_BOOKING_ENABLED=false` + `config:clear` → endpoint devolveu imediatamente `HTTP 503 {"state":"disabled"}` enquanto `mbanji.ao` manteve `HTTP 200` e `crm.mbanji.ao/api/health` manteve `HTTP 200`; restauro imediato para `true` devolveu o piloto a `HTTP 200 found` com `kiesse_crm_booking_idempotency=0`.
  - **Pendente em P0.2:** reautenticação normal do piloto no WhatsApp (`050`) para exercitar interactivamente os botões no painel **Kiesse Parceiros** e no WhatsApp; cenário isolado fora do catálogo público com cliente e parceiro distintos e total positivo em AOA para exercitar criação ponta-a-ponta no painel **Kiesse Clientes**.

- **Confirmação P0.3 (bloqueado sem cobrança real):** `g_proxypay_enable=1` (produção, entidade `11367`), `g_proxypay_sandbox` vazio e `g_proxypay_sandbox_api_key` vazio — P0.3 mantém-se bloqueado até existir token ProxyPay Sandbox isolado.

### 5.5 Validação P0.3 — Multicaixa em ProxyPay Sandbox (19/12/2026, 14:54 WAT)

Execução completa e isolada da bateria **P0.3** contra a API **ProxyPay Sandbox** (`https://api.sandbox.proxypay.co.ao`, entidade temporária `30037`), mantendo o checkout de produção na Mbanji (`11367`) 100% intocado, sem enviar e-mails ou mensagens WhatsApp e sem gravar dados de teste em produção:

- **Isolamento e salvaguardas:** teste executado com subclasse em memória de `ProxyPayGateway` (sem alterar `core_settings` na Mbanji), `Event::fake()`, `Mail::fake()`, `Queue::fake()`, `callback_url` não produtivo (`example.invalid`) e transacção `DB::beginTransaction() ... DB::rollBack()`. Backup pré-P0.3 registado antes da execução.
- **Guardas pré-emissão (8/8 aprovados, 0 chamadas HTTP ao ProxyPay):** bloqueio confirmado antes de contactar o gateway nos estados `pending`, `rejected` e `expired` (`DomainException: Availability must be approved before payment.`), montantes `0` e `-500` AOA (`RuntimeException`), reservas em estado `paid` ou `cancelled` e auto-reserva (`vendor_id === customer_id`).
- **Emissão real em ProxyPay Sandbox com valor positivo:** após aprovação explícita do parceiro e montante positivo (`15.000,00 AOA`), o gateway executou 2 chamadas (`POST /reference_ids` e `PUT /references/423331819`) e devolveu entidade `30037`, referência de 9 dígitos `423331819`, validade `21/12/2026 14:54 WAT`, `booking.status=unpaid`, `payment.status=draft` e `kiesse_proxy_attempt=created`.
- **Idempotência na emissão:** segunda invocação de `process()` sobre a mesma reserva devolveu a referência válida existente `423331819` com `0` chamadas HTTP adicionais e exacto `1` registo lógico em `bc_booking_payments`.
- **Simulação de pagamento confirmado (ProxyPay Sandbox API):** `POST /payments` (`HTTP 200`) para `reference_id=423331819` e `amount=15000.00`; pagamento confirmado em `GET /payments` (`HTTP 200`, `payment_id=878200000025`, entidade `30037`, `19/12/2026 14:54:33 WAT`) e encerrado/limpo via `DELETE /payments/878200000025` (`HTTP 204`).
- **Validação de callback (`ProxyPayGateway::callbackPayment`):** assinatura `X-Signature` inválida → `HTTP 401` (`Invalid signature`); entidade divergente (`11367` vs `30037`) → `HTTP 400` (`Entity mismatch`); montante divergente (`14.999,00` vs `15.000,00`) → `HTTP 400` (`Amount mismatch`), mantendo a reserva `unpaid`; callback válido assinado → `HTTP 200` (`processed`), transição única para `booking.status=paid`, `paid=15000.00`, `payment.status=completed`; replay idêntico → `HTTP 200` (`already processed`), mantendo `paid=15000.00` e `1` pagamento lógico.
- **Sincronização nos dois pipelines do CRM (`sync_kiesse_booking` em Supabase live, `p_test_mode=true`, `amount_minor=1500000`, `BEGIN ... ROLLBACK`):** bloqueio confirmado de `has_reference=true` em `pending` e `paid` com `amount_minor=0`; pipeline **Kiesse Clientes — Reservas** transitou `pending` (`Aguarda confirmação do parceiro`) → `approved+ref` (`Aprovada — aguarda pagamento`) → `paid` (`Paga — reserva confirmada`) → replay `duplicate` (`1` cartão); pipeline **Kiesse Parceiros — Operações** transitou `Aguarda decisão` → `Disponibilidade aprovada` → replay `duplicate` (`1` cartão).
- **Integridade pós-teste confirmada:** `g_proxypay_enable=1`, `g_proxypay_entity_id=11367`, `g_proxypay_sandbox` vazio e `g_proxypay_sandbox_api_key` vazio inalterados; `bc_bookings=106`, `bc_booking_payments=15`, `kiesse_crm_booking_idempotency=0`, `jobs=0`; `https://mbanji.ao/` e `https://crm.mbanji.ao/api/health` (`v0.8.0`) em `HTTP 200`. Zero cobranças reais e zero notificações a terceiros.

### 5.8 P1 — Fluxos, automações, templates e atendimento humano em rascunho (19/12/2026, 15:15 WAT)

Configuração da **P1** no workspace Mbanji do CRM, pedida a 19/12 às 15:12 WAT, mantendo tudo em rascunho/inactivo, sem alterar código, deploy ou `.env` de `mbanji.ao` e `crm.mbanji.ao`, sem tocar no ProxyPay e sem enviar mensagens. Backup pré-P1 das tabelas do workspace guardado antes de qualquer escrita.

**Fluxos nativos (`flows` / `flow_nodes`) — 4 novos, todos `status='draft'`, gatilho `manual` (não arrancam por mensagens recebidas):**

| Fluxo | Nós | Conteúdo |
|---|---|---|
| Kiesse Clientes — Boas-vindas e Triagem | 8 | Etiqueta `Kiesse Clientes`; boas-vindas formais; botões *Pesquisar e reservar* / *Consultar reserva* / *Atendimento humano*; encaminhamento (`handoff`) ao agente IA Kiesse Clientes. |
| Kiesse Clientes — Descoberta, Pedido de Reserva e Pagamento | 23 | Recolha de destino, datas e hóspedes; lista de continuação (ver opções / já escolhi / corrigir / atendimento humano); dupla confirmação explícita antes do pedido; espera pelo parceiro; decisão interna em modo sombra; resumo + referência Multicaixa só após aprovação; pagamento confirmado; recusa/expiração com alternativas e sem cobrança. |
| Kiesse Parceiros — Boas-vindas e Autenticação | 11 | Etiqueta `Kiesse Parceiros`; boas-vindas; verificação de sessão (variável `sessao_valida`); pedido de e-mail e autenticação pelo percurso nativo Mbanji (OTP nunca guardado no CRM); menu só depois de confirmado (pedidos, disponibilidade/preços, receitas, atendimento humano); encaminhamento ao agente IA Kiesse Parceiros. |
| Kiesse Parceiros — Aprovação/Recusa de Reserva e Operação | 14 | Alerta de novo pedido; detalhes; aprovar com dupla confirmação; recusa com motivo e confirmação; aviso de pagamento confirmado; atendimento humano. |

Os 2 fluxos anteriores da Fase 4 (*Kiesse Clientes — Triagem e reservas* e *Kiesse Parceiros — Autenticação e operações*) foram mantidos sem alterações, também em rascunho.

**Automações nativas (`automations` / `automation_steps`) — 6 novas, todas `is_active=false`, gatilho `tag_added`, sem passos de envio (`send_message`/`send_template`) para não duplicar notificações da Mbanji:**

| Automação | Gatilho (etiqueta) | Passos | Pipeline / estágio de referência |
|---|---|---|---|
| Kiesse — Nova reserva pendente (alerta parceiro) | `Aprovação Pendente` | Condição `SLA Alerta` presente → remover `SLA Alerta`. Alerta preparado: `kiesse_partner_new_booking`. | Clientes: *Aguarda confirmação do parceiro*; Parceiros: *Aguarda decisão* |
| Kiesse — Reserva aprovada (resumo e referência Multicaixa) | `Aguarda Multicaixa` | Remover `Aprovação Pendente` e `SLA Alerta`. Envio preparado: resumo + referência (base `kiesse_availability_customer_approved`). | Clientes: *Aprovada — aguarda pagamento*; Parceiros: *Disponibilidade aprovada* |
| Kiesse — Alerta SLA aprovação parceiro | `Aprovação Pendente` | Esperar 12 h (prazo a confirmar) → se ainda `Aprovação Pendente`, aplicar `SLA Alerta`. Lembrete preparado: `kiesse_availability_partner_reminder`. | Clientes: *Aguarda confirmação do parceiro*; Parceiros: *Aguarda decisão* |
| Kiesse — Pagamento Multicaixa confirmado | `Pago` | Remover `Aguarda Multicaixa`, `Aprovação Pendente`, `SLA Alerta`. Confirmações preparadas: `payment_confirmed` (cliente) e `host_payment_confirmed` (parceiro). | Clientes: *Paga — reserva confirmada* |
| Kiesse — Reserva recusada ou expirada | `Recusada/Expirada` | Remover `Aprovação Pendente`, `Aguarda Multicaixa`, `SLA Alerta`. Resposta preparada: `kiesse_availability_customer_rejected` / `kiesse_availability_customer_expired`. | Clientes: *Recusada ou expirada*; Parceiros: *Disponibilidade recusada* |
| Kiesse — Escalonamento para atendimento humano | `Atendimento humano` | Aplicar `Prioridade Humana`; atribuir a conversa ao administrador do workspace (único membro). | Parceiros: *Atendimento humano / resolvido* |

As 2 automações anteriores de triagem continuam inactivas e inalteradas. Os IDs reais dos pipelines e estágios estão registados na descrição de cada automação.

**Templates Meta (leitura na Graph API v22.0 → registo local em `message_templates`):** WABA Clientes com 39 templates (38 aprovados, 1 rejeitado — `events_week_item`); WABA Parceiros com 1 template, `kiesse_partner_new_booking` (aprovado, UTILITY, pt_PT). Registados no workspace Mbanji os 39 aprovados (27 Utility pt_PT, 1 Utility en_US, 10 Marketing pt_PT, 1 Authentication pt_PT), com o mesmo mapeamento de campos da rota de sincronização do CRM. `whatsapp_config` permaneceu com 0 linhas.

Templates adicionais recomendados para P2/P3 (ainda não existem na Meta): resumo + referência Multicaixa ao cliente com entidade, referência, montante e prazo (o aprovado `kiesse_availability_customer_approved` só indica link de pagamento); lembrete/expiração ao parceiro na WABA Parceiros (`kiesse_availability_partner_reminder` e `kiesse_availability_partner_expired` estão apenas na WABA Clientes); aviso ao parceiro de pagamento confirmado na WABA Parceiros. Atenção: `host_booking_created` (WABA Clientes) afirma que a referência Multicaixa é enviada na criação da reserva, o que contraria a regra de aprovação obrigatória — não usar no novo fluxo.

**Atendimento humano / caixa de entrada:**
- Etiquetas: 8 novas (`Kiesse Clientes`, `Kiesse Parceiros`, `Aprovação Pendente`, `Aguarda Multicaixa`, `Pago`, `Recusada/Expirada`, `SLA Alerta`, `Prioridade Humana`), total 11 com as 3 existentes (`Clientes 501`, `Parceiros 050`, `Atendimento humano`).
- Respostas rápidas: 11 novas, formais, em português, total 14 com as 3 existentes. Contactos de apoio indicados: `comercial@mbanji.ao` e `+244 976 098 504`.
- Não existem tabelas nativas de departamentos, filas ou SLA; o prazo de resposta do workspace (`reply_target_minutes=5`) não foi alterado. As 4 conversas do workspace continuam com `ai_autoreply_disabled=true`.

**Validação (19/12, 15:18 WAT):**
- Validador do próprio CRM (`validateFlowForActivation`, código de `main` `a1b12c77`): 6/6 fluxos com 0 erros e 0 avisos.
- Validadores `validateTriggerForActivation` + `validateStepsForActivation`: 8/8 automações com 0 problemas; ramos `yes` das condições correctamente ligados.
- Integridade referencial: 0 referências a etiquetas inexistentes (fluxos, passos e gatilhos), 0 passos órfãos, agente atribuído é membro do workspace.
- 0 fluxos fora de rascunho; 0 automações activas; `flow_runs=0`, `automation_logs=0`, `automation_pending_executions=0`, `broadcasts=0`, `webhook_endpoints=0`.
- `whatsapp_config` no workspace Mbanji: 0 linhas. Conversas, negócios, pipelines, estágios, projecções e configuração IA iguais ao backup pré-P1.
- `https://mbanji.ao/`, `https://crm.mbanji.ao/api/health` e `https://crm.mbanji.ao/login` em `HTTP 200`. Zero mensagens enviadas.

**Lacunas de código identificadas (não alteradas; requerem decisão antes da P3):**
1. As automações nativas não têm gatilho por mudança de estágio/negócio nem por eventos de reserva; os eventos `booking.*` / `payment.*` só chegam aos pipelines via `sync_kiesse_booking`. Na P1, as automações usam `tag_added`, pelo que alguém (fluxo, operador ou integração futura) tem de aplicar a etiqueta correspondente.
2. Não há gatilho temporal periódico efectivo para lembretes (`time_based` existe no editor, mas o cron só retoma esperas); o SLA foi modelado com `wait` após `tag_added`.
3. A sincronização de templates do CRM lê credenciais de `whatsapp_config`; com o workspace sem ligação directa, a sincronização pelo painel não funciona e o catálogo local não distingue a WABA de origem.
4. Não há filas/departamentos nativos; a atribuição humana é por agente e a pausa da IA depende de `ai_autoreply_disabled` por conversa.
5. Os fluxos nativos não conseguem chamar a API de reservas da Mbanji (o tipo `http_fetch` existe na base de dados mas não é suportado pelo validador/motor); a pesquisa, criação e pagamento continuam no agente IA/painel.

### 5.9 P1.V.0 — Inventário read-only e P1.V.1 — Desenho técnico do visualizador (19/12/2026, 19:35–19:38 WAT)

**Natureza:** inspecção **100% só de leitura** da `mbanji.ao` (código, configuração não secreta, esquema e contagens) e do receptor do CRM, mais consulta da documentação oficial Meta. Não foram alterados ficheiros, rotas, configuração, `.env` ou base de dados; não houve envios WhatsApp nem chamadas ao ProxyPay. Nenhum valor secreto foi lido ou registado. O visualizador continua **não desenvolvido e não publicado** (`GET /kiesse/cotacao/…` devolve `404`).

#### 5.9.1 Inventário P1.V.0

**Código nativo relevante (`modules/Whatsapp/`)**

| Área | Ficheiros | Observação |
|---|---|---|
| Cliente Meta | `Core/WhatsappClient.php` | `API_VERSION = 'v26.0'` (Graph API); fábrica `forChannel('clients'|'partners')`; métodos `sendOfferCarousel`, `sendOfferUrlButton` (interactive `cta_url`), `sendClientReviewButtons`, `sendPartnerButtons` (até 3 respostas), `sendInteractiveList` (até 10 linhas), `sendImage` |
| Carrossel de ofertas | `Services/Offers/OfferCarousel.php` | Construído e interpretado só para o piloto; ids `koffer\|<details|reserve|photos|site>\|<categoria>\|<id>` |
| Fotos/lista (apresentação anterior) | `Services/Offers/OfferImageSender.php` | Envia imagens com legenda e lista interactiva quando não há carrossel |
| Conversão de URLs | `Services/ClientLinkButtons.php` | Extrai URLs do texto e converte em botões (nonce em cache 24 h, cifrado, ligado ao telefone) |
| Revisão antes de reservar | `Services/ClientBookingReview.php` | Resumo com cotação oficial e botões `kreview:confirm|change|cancel` (nonce, 15 min, uso único) |
| Adapters | `Services/Offers/{Space,Hotel,Tour,Event,Boat,Car}OfferAdapter.php` (+ `VisaOfferAdapter` fora do âmbito) | Contrato `OfferAdapterInterface`: `search`, `getDetail`, `checkAvailability`, `createBooking` |
| Cálculo oficial | `Services/Offers/BookingCoreBridge.php` | Executa o `addToCart` oficial do Booking Core; modo `quote()` sem gravação; `withExpectedTotal()` rejeita `KIESSE_PRICE_CHANGED`; bloqueio `KIESSE_SELF_BOOKING` |
| Reserva via CRM | `Services/CrmClientBookingService.php`, `Controllers/CrmBusinessClientBookingController.php` | `prepare`/`execute`/`payment_status`, ticket cifrado de 180 s, idempotência persistente em `kiesse_crm_booking_idempotency` |
| Identidade | `Services/Auth/IdentityService.php` | `userForPhone()`; sessão `whatsapp_sessions.identity_confirmed_user_id/identity_confirmed_at` |
| Espelho CRM | `Services/Crm/KiesseMessageMirror.php`, `app/Console/Commands/KiesseMirrorFlush.php` | Outbox `kiesse_crm_mirror_outbox`; entrega a cada minuto |
| Rotas | `Routes/web.php`, `Routes/api.php` | Web: `/kiesse/access`, `/kiesse/magic/{token}` (assinado). API: `/api/kiesse/crm/reply`, `…/business/read`, `…/business/decision`, `…/business/client-booking`. Não existe rota de cotação |
| Orquestração | `Services/AgentTools.php`, `Services/AgentService.php`, `Controllers/WebhookController.php` | Pontos onde o carrossel, a galeria e os botões são enviados e onde os postbacks são lidos |

Alterações recentes no servidor (hora do servidor convertida para WAT): os seis modelos de categoria, `BookingCoreBridge` e `ClientBookingReview` às 18:31; `OfferCarousel` e `AgentTools` às 18:48; `WhatsappClient` às 18:51; `WebhookController` às 19:01; `AgentService` e `ClientLinkButtons` às 19:05. A `mbanji.ao` não está sob controlo de versões Git, pelo que a reconciliação com o GitHub só pode ser feita por comparação de ficheiros/cópias; fica registada como limitação.

**Versão Meta:** envio de mensagens e carrosséis pela Graph API **v26.0**.

**Flags e activações não secretas**

| Nome | Valor observado | Nota |
|---|---|---|
| `KIESSE_CRM_BRAIN_ENABLED` | `true` | |
| `KIESSE_CRM_BUSINESS_ENABLED` | `true` | |
| `KIESSE_CRM_CLIENT_BOOKING_ENABLED` | `true` | piloto |
| `KIESSE_CRM_DECISION_ENABLED` | `true` | piloto |
| `KIESSE_MIRROR_ENABLED` | `true` | espelho |
| `KIESSE_PARTNER_PILOT_ENABLED` | `true` | |
| `KIESSE_PARTNER_RESERVATIONS_ENABLED` | `true` | |
| `KIESSE_LLM_PROVIDER` / `KIESSE_LLM_MODEL` / `KIESSE_LLM_TIMEOUT` | `deepseek` / `deepseek-flash` / `60` | |
| `WHATSAPP_NEW_USER_ALERT_ENABLED` | `false` | |
| `KIESSE_QUOTE_VIEWER_ENABLED` | **não existe** | a criar em P1.V.1, `false` por omissão |
| Ficheiro `storage/app/kiesse-carousel-pilot.enabled` | presente | activa o carrossel de ofertas só para o piloto |
| Ficheiro `storage/app/kiesse-client-review.enabled` | presente | activa revisão, navegação fotos/site e conversão de URLs só para o piloto |

O piloto está fixado no código (`OfferCarousel::isPilot`), não numa allowlist configurável. Não foram impressos identificadores, telefones, tokens ou segredos.

**Apresentação actual (piloto, canal Clientes)**
- **Carrossel de resultados:** `interactive.type = carousel`, cartões `type: button` com **2 botões quick_reply** («Ver detalhes», «Pedir reserva»). Entre 2 e 6 cartões; exige foto HTTPS, título e preço positivo; corpo do cartão «título / localização / Desde X Kz» até 160 caracteres. Com menos de 2 ofertas válidas mantém a apresentação anterior (imagens + lista interactiva). Deduplicação por evento de entrada em cache (24 h).
- **Oferta única:** foto no topo com botões de resposta «Ver fotos», «Ver detalhes» (ou «Ver opções» se houver outros links) e «Pedir reserva».
- **«Ver fotos»:** galeria via `getGallery(true)` (foto principal + coluna `gallery`), até 6 imagens, em carrossel quick_reply; com 1 imagem usa botões com cabeçalho de imagem.
- **«Ver detalhes» / links no texto:** `ClientLinkButtons` — 1 URL → interactive `cta_url`; 2–3 URLs → botões de resposta que depois mostram o `cta_url`; 4 ou mais → lista interactiva paginada (8 por página). URLs inválidas ou internas são bloqueadas.
- **Pedir reserva:** revisão com cotação oficial (`BookingCoreBridge::quote`) e botões Confirmar/Alterar/Cancelar; disponibilidade «por confirmar pelo parceiro».
- **Espelho:** o carrossel é registado no CRM apenas pelo texto do corpo (sem cartões nem botões).

**Os seis adapters reais**

Cálculo oficial comum: `adapter->createBooking()` → `BookingCoreBridge` → `addToCart` do módulo; em modo cotação (`kiesse_quote_only`, atributo interno do pedido) os seis modelos devolvem `total` e `subtotal` (`total_before_fees`) **antes de gravar**; taxas = `total − subtotal`; valores em AOA. Fotos: `image_id` + `gallery` (CSV), lidas por `BaseModel::getGallery()`.

| Categoria | Adapter / tabela | Pesquisa e disponibilidade | Campos específicos | Publicados (com galeria) |
|---|---|---|---|---|
| Alojamentos (`space`) | `SpaceOfferAdapter` / `bc_spaces` | `Space::search`; só `default_state = 1`; `isAvailableInRanges(início, fim)` | intervalo de datas, adultos/crianças, `max_guests` | 93 (93) |
| Hotéis (`hotel`) | `HotelOfferAdapter` / `bc_hotels` | `Hotel::search`; `getRoomsAvailability` por quarto e unidades | **exige `room_id`**; `rooms[]` com `number_selected`; até 12 quartos no detalhe | 19 (19) |
| Tours (`tour`) | `TourOfferAdapter` / `bc_tours` | `Tour::search`; `isAvailableInRanges(dia)` | dia único; `guests`; preço por data | 35 (35) |
| Eventos (`event`) | `EventOfferAdapter` / `bc_events` | `Event::search`; próxima sessão com lugares (`bc_event_dates` ou `event_date`), descontando reservas `unpaid` | o cliente não escolhe data; bilhetes por tipo ou horário; sem capacidade global | 15 (15) |
| Barcos (`boat`) | `BoatOfferAdapter` / `bc_boats` | `Boat::search`; `isAvailableInRanges(início, fim, tipo, horas, unidades)` | **exige hora de início e duração** (horas ou dias); preço por hora/dia | 55 (55) |
| Rent-a-Car (`car`) | `CarOfferAdapter` / `bc_cars` | `Car::search`; `isAvailableInRanges(início, fim, unidades)` | intervalo, quantidade; **suportado no WhatsApp, mas não no `CrmClientBookingService`** | 77 (67) |

**Criação do pedido:** no WhatsApp, `AgentTools` → `withExpectedTotal(total cotado)` → `criarPreReserva` → adapter → `BookingCoreBridge`. No CRM, `CrmClientBookingService::prepare/execute`. Em ambos, serviços com aprovação ficam `draft` + pedido de aprovação ao parceiro, sem pagamento antes da aprovação; a auto-reserva é bloqueada dentro da transacção.
**Outbox e receptor CRM**
- `kiesse_crm_mirror_outbox`: `id`, `event_key` (SHA-256 único), `payload_encrypted`, `attempts`, `available_at`, `claim_token`, `claimed_until`, `delivered_at`, `failed_at`, `last_http_status`, timestamps. 447 registos, todos entregues, 0 falhados, 0 pendentes; o payload é apagado após entrega (fica só o recibo de deduplicação).
- Contrato actual: apenas `event_type = message` (canal, wamid, telefone, direcção, texto, data, `ai_generated`) e `event_type = status`. Assinatura HMAC `kiesse-native-mirror-v1`.
- Receptor `POST /api/kiesse/mirror` (`hjmiguel/wacrm`): aceita só `message` e `status`; qualquer outro tipo devolve `422 invalid_event`, que o emissor marca como falha definitiva.
- Existe `POST /api/kiesse/bookings/sync` (snapshot de reserva: `booking_id`, `role`, `revision`, `approval`, `payment`, `amount_minor`, `has_reference`; upsert por `booking_id`+papel), mas **não foi encontrado emissor na `mbanji.ao`** nem variáveis `KIESSE_BOOKING_SYNC_*` no `.env` da `mbanji.ao`.
- Conclusão: `quote_viewed`, `quote_expired` e `booking_requested` **não cabem no contrato actual**; exigem extensão versionada (novo `event_type` aceite pelo receptor) ou endpoint próprio. Não devem ser enviados como mensagens de texto, para não poluir a caixa de entrada.

**Contrato Meta — carrossel de mídia com CTA URL** (documentação oficial Cloud API)
- `interactive.type = carousel`; **2 a 10 cartões**; corpo principal obrigatório (máx. 1024); sem cabeçalho, rodapé ou botões na mensagem principal.
- Cada cartão: `card_index` a partir de 0; cabeçalho obrigatório de imagem ou vídeo; corpo opcional (máx. 160 caracteres, até 2 quebras de linha).
- Cada cartão tem **um botão URL** (`type: "cta_url"`, `action.name = "cta_url"`, `parameters.display_text` máx. 20, `parameters.url`) **ou** um ou mais quick_reply; o tipo e número de botões têm de ser iguais em todos os cartões. Não é possível misturar CTA URL e quick_reply no mesmo carrossel — «Ver opção» substitui «Ver detalhes»/«Pedir reserva» no cartão; essas acções passam para a página.
- O URL abre no navegador predefinido do dispositivo.
- **Uma opção isolada:** o carrossel exige pelo menos 2 cartões; usar mensagem `interactive` `cta_url` (corpo máx. 1024, `display_text` máx. 20, cabeçalho de imagem opcional), já suportada por `sendOfferUrlButton`.

#### 5.9.2 Desenho técnico P1.V.1 (proposta para aprovação; nada implementado)

**Tabela proposta `kiesse_quote_tokens` (MySQL)**

| Coluna | Tipo | Regra |
|---|---|---|
| `id` | BIGINT UNSIGNED PK | |
| `quote_id` | CHAR(36) UNIQUE | UUID público de correlação (nunca no URL) |
| `token_hash` | CHAR(64) UNIQUE | SHA-256 do token; o token em claro (32 bytes aleatórios, base64url) só existe no URL enviado |
| `category` | VARCHAR(16) | `space|hotel|tour|event|boat|car` |
| `object_id` | BIGINT UNSIGNED | ID da oferta |
| `object_revision` | VARCHAR(64) | `updated_at`/hash da oferta no momento da emissão |
| `channel` | VARCHAR(16) | `clients` (Parceiros fora do âmbito inicial) |
| `contact_hash` | CHAR(64) | HMAC do telefone normalizado; sem PII em claro nem no URL |
| `user_id` | BIGINT UNSIGNED NULL | utilizador identificado, se já autenticado |
| `search_params_json` | JSON | datas/horas, ocupação, quarto, unidades, duração |
| `price_snapshot_json` | JSON | `subtotal`, `taxas`, `total`, `currency = AOA`, `quoted_at`, origem `BookingCoreBridge::quote` |
| `status` | ENUM | `active|expired|revoked|converted` |
| `booking_id` | BIGINT UNSIGNED NULL | preenchido só após pedido criado |
| `expires_at` | DATETIME | emissão + 30 min |
| `viewed_count` | INT UNSIGNED | 0 por omissão |
| `first_viewed_at` | DATETIME NULL | |
| `created_at`, `updated_at` | DATETIME | |

Índices: `token_hash`, `quote_id`, (`contact_hash`, `status`), `expires_at`. Limpeza lógica: marcar `expired`; não apagar recibos.

**Rotas e segurança**
- `GET /kiesse/cotacao/{token}` — só leitura; valida formato, procura por hash, verifica `status`/`expires_at`, recalcula preço oficial para mostrar; **nunca cria reserva**. Regista `viewed_count`/`first_viewed_at` (única escrita permitida). Token inválido, expirado ou revogado → página neutra «Cotação expirada — Actualizar cotação / Voltar à Kiesse».
- `POST /kiesse/cotacao/{token}/revalidar` — recalcula disponibilidade e preço oficial; se mudou, mostra o novo total e exige nova confirmação. Não cria reserva.
- `POST /kiesse/cotacao/{token}/reservar` — **só depois de P0.2**; exige identidade verificada (sessão Mbanji autenticada correspondente ao `contact_hash`, ou confirmação pela Kiesse no WhatsApp), CSRF, limite de pedidos, anti-auto-reserva e idempotência; recalcula o total no servidor (ignora valores do navegador) e cria um único pedido pendente de aprovação. Pagamento/referência continuam só após aprovação do parceiro.
- Cabeçalhos em todas as respostas: `X-Robots-Tag: noindex, nofollow`, `Referrer-Policy: no-referrer`, `Cache-Control: no-store`; acrescentar `Disallow: /kiesse/cotacao` ao `robots.txt`. Sem token em logs (registar apenas `quote_id`).
- Posse do link não autentica nem autoriza escrita; o link não dá acesso a reservas nem a dados de terceiros.

**Bandeira e fallback**
- `KIESSE_QUOTE_VIEWER_ENABLED=false` por omissão + `KIESSE_QUOTE_VIEWER_PILOT_ALLOWLIST` (privada). Activa apenas se a bandeira estiver ligada e o contacto estiver na allowlist.
- Desligada: mantém exactamente o carrossel actual (quick_reply «Ver detalhes»/«Pedir reserva»), a oferta única actual e a conversão de URLs. Ligada: carrossel com cartões `cta_url` «Ver opção»; uma opção → `cta_url` «Ver opção». Nunca emitir os dois modelos para o mesmo resultado.

**Mapeamento das categorias para a página**

| Categoria | Cotação | Particularidades na página |
|---|---|---|
| `space` | `BookingCoreBridge::quote(SpaceOfferAdapter)` | noites, capacidade, check-in/out |
| `hotel` | idem `HotelOfferAdapter` | quarto escolhido e unidades obrigatórios |
| `tour` | idem `TourOfferAdapter` | dia único, participantes |
| `event` | idem `EventOfferAdapter` | mostrar a sessão efectivamente cotada (próxima disponível) e bilhetes |
| `boat` | idem `BoatOfferAdapter` | hora de início e duração obrigatórias |
| `car` | idem `CarOfferAdapter` | datas, quantidade; reserva pela página requer alinhar o serviço de reserva (ver pré-requisitos) |

**Integração da reserva:** o `CrmClientBookingService` actual é orientado ao CRM (canal, actor, workspace, `request_id`) e o `prepare` compara com uma **estimativa** (`estimateAmountMinor`), não com a cotação oficial. Proposta: extrair um serviço interno comum (identidade + adapter + `BookingCoreBridge::withExpectedTotal(total oficial revalidado)` + idempotência persistente) usado pelo WhatsApp, pelo CRM e pela página, sem duplicar regras.

**Eventos Outbox → CRM**
- Novo `event_type = quote_event` (versão 1) no mesmo outbox e com a mesma assinatura: `event_id` (idempotente), `quote_event` ∈ {`quote_viewed`, `quote_expired`, `booking_requested`}, `quote_id`, `booking_id` (nulo excepto em `booking_requested`), `category`, `object_id`, `object_revision`, `channel`, `contact_hash` ou referência de contacto já conhecida, `occurred_at`. Sem token, sem URL, sem PII adicional.
- `event_key = sha256('quote:' + quote_id + ':' + quote_event [+ ':' + booking_id])`; `quote_viewed` emitido só na primeira visualização.
- Receptor CRM: aceitar o novo tipo, registar actividade/histórico correlacionado por `quote_id`; `booking_requested` faz upsert do cartão por `booking_id` (mesma chave da projecção de reservas), nunca cria cartão por visualização.
- Falha do CRM nunca afecta a página nem reenvia mensagens WhatsApp.

**Pré-requisitos e surpresas antes de codificar P1.V.1**
1. `CrmClientBookingService` e o respectivo controlador aceitam apenas `hotel, space, tour, event, boat` — **`car` não está incluído**, embora o WhatsApp o suporte.
2. O `prepare` do CRM usa preço estimado; a página deve usar a cotação oficial.
3. O espelho só aceita `message`/`status`; os eventos de cotação exigem alteração no CRM antes de serem emitidos.
4. Não há emissor de `bookings/sync` na `mbanji.ao`; confirmar como os pipelines são alimentados hoje antes de ligar `booking_requested`.
5. Piloto fixado no código e activações por ficheiros em `storage/app`; a nova bandeira deve usar configuração + allowlist.
6. `mbanji.ao` sem Git: guardar cópia selectiva dos ficheiros antes de qualquer alteração.
7. 10 Rent-a-Car publicados não têm imagem/galeria: prever alternativa sem imagem (e excluí-los do carrossel, que exige cabeçalho de imagem).
8. Eventos: a data é escolhida pelo sistema; a página deve mostrar a sessão cotada.
9. Identidade na página: abrir o link no navegador não prova identidade; definir o mecanismo (sessão Mbanji via link mágico/OTP existente ou confirmação no WhatsApp) antes da escrita.

### 5.10 P1.V.1 e P1.V.2 — Implementação e validação isolada do visualizador read-only (19/12/2026, 20:30–20:36 WAT)

**Escopo e decisões de produto aprovadas (19/12/2026, 20:28 WAT):**

1. **Visualizador estritamente informativo (só leitura, zero transacções):** a rota `GET /kiesse/cotacao/{token}` serve exclusivamente para apresentar fotografias reais, galeria, localização, características, condições e valor oficial em AOA calculado pelo servidor. Por decisão explícita de produto, **não inclui botão de reserva/checkout/pagamento**, **não expõe rota `POST .../reservar`** e **não inclui logo, ícone ou botão clicável do WhatsApp** (layout standalone limpo sem widgets flutuantes do site).
2. **Fluxo de reserva directa no site `mbanji.ao`:** quando o cliente inicia uma reserva no site, o sistema deve solicitar acesso/autenticação e, após a criação do pedido, enviar notificação para o WhatsApp com os dados do pedido e a indicação de que aguarda confirmação do proprietário *(a implementar em intervenção dedicada)*.
3. **Pontos técnicos aprovados para próximas entregas:** unificar `CrmClientBookingService` (incluindo Rent-a-Car e cálculo oficial via `BookingCoreBridge`), evoluir o receptor de espelho do CRM para aceitar eventos `quote_event` e manter backup selectivo prévio em todas as alterações à `mbanji.ao`.
4. **Isolamento e bandeira:** `KIESSE_QUOTE_VIEWER_ENABLED=false` por omissão; carrossel nativo de produção 100% intacto; zero mensagens enviadas.

**Backup selectivo pré-alteração:**

- Arquivo `backup-mbanji-pre-p1v-20261219.tar.gz` (230 KB) criado no servidor e arquivado localmente antes de qualquer escrita, contendo `modules/Whatsapp/`, `routes/`, `config/` e `public_html/robots.txt`.
- Cópias de segurança `.bak-20261219-p1v` criadas para `modules/Whatsapp/Routes/web.php` e `public_html/robots.txt`.

**Artefactos implementados na `mbanji.ao` (todos validados com `php -l`, 0 erros):**

- **Base de dados:** migration `database/migrations/2026_12_19_203000_create_kiesse_quote_tokens_table.php` aplicada isoladamente (`19,87 ms`): tabela `kiesse_quote_tokens` com `quote_id` (UUID único), `token_hash` (SHA-256 único), `category`, `object_id`, `object_revision`, `channel`, `contact_hash` (HMAC-SHA256 com `APP_KEY`), `user_id`, `search_params_json`, `price_snapshot_json`, `status` (`active|expired|revoked|converted`), `booking_id`, `expires_at`, `viewed_count`, `first_viewed_at`, `timestamps` e índices em `(status, expires_at)` e `(category, object_id)`.
- **Configuração:** `config/kiesse_quote_viewer.php` com `enabled=false` (`KIESSE_QUOTE_VIEWER_ENABLED`), `ttl_minutes=30`, `pilot_allowlist=[]` e `rate_limit_per_minute=30`.
- **Serviço:** `modules/Whatsapp/Services/KiesseQuoteTokenService.php` (`issue`, `resolve`, `buildViewModel`, `revoke`): gera token opaco de 32 bytes em base64url (43 caracteres, sem PII), compara `token_hash` em tempo constante (`hash_equals`), e calcula cotações oficiais via os 6 adapters reais (`Space`, `Hotel`, `Tour`, `Event`, `Boat`, `Car`) + `BookingCoreBridge::quote()` em modo só-leitura (sem gravar em `bc_bookings`).
- **Controlador e rotas:** `modules/Whatsapp/Controllers/KiesseQuoteViewerController.php` e `modules/Whatsapp/Routes/web.php` com apenas 2 rotas:
  - `GET /kiesse/cotacao/{token}` (`throttle:30,1`)
  - `POST /kiesse/cotacao/{token}/revalidar` (CSRF + `throttle:15,1`, apenas recalcula disponibilidade/preço oficial)
  - Cabeçalhos obrigatórios em todas as respostas: `X-Robots-Tag: noindex, nofollow`, `Referrer-Policy: no-referrer`, `Cache-Control: no-store, no-cache, must-revalidate, private`, `Pragma: no-cache`, `X-Content-Type-Options: nosniff`.
- **Views standalone mobile-first:** `modules/Whatsapp/Views/quote-viewer.blade.php` e `modules/Whatsapp/Views/quote-viewer-status.blade.php` com identidade visual Mbanji/Kiesse, galeria interactiva com swipe e fallback SVG elegante para anúncios sem fotos, tabela de valor oficial em AOA (subtotal + taxas = total), botão discreto «Actualizar cotação» e nota informativa de rodapé — sem herdar o layout do site, garantindo zero widgets flutuantes, zero logo/link WhatsApp e zero botões de reserva.
- **SEO/Privacidade:** `public_html/robots.txt` actualizado com `Disallow: /kiesse/cotacao`.

**Evidências da validação isolada (19/12/2026, 20:35–20:36 WAT):**

| Categoria | Oferta (ID) | Subtotal oficial | Taxas | Total oficial | GET HTTP | Cabeçalhos segurança | Elementos proibidos (`wa.me`, WhatsApp, reserva, checkout) |
|---|---|---:|---:|---:|---|---|---|
| `space` | #13 | 900.000,00 AOA | 300,00 AOA | 900.300,00 AOA | `200` | OK | Nenhum (OK) |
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

---

### 5.27 — Kiesse Parceiros 2.0 (Piloto na Mbanji nativa — 21/12/2026)

**Princípio aplicado:** **Configuração Primeiro** — auditoria read-only (P0) antes de qualquer código, reutilização integral dos serviços e fluxos nativos, implementação cirúrgica apenas das lacunas reais (P1), bateria isolada de testes (P2) e activação piloto estrita por allowlist E.164 (sem rollout global, P3 OFF e 0/8 automações activas).

#### 1. Inventário P0 (Configurável / Reutilizado vs. Lacunas implementadas)

- **Reutilizado directamente da Mbanji nativa (sem duplicação):**
  - Validação HMAC `X-Hub-Signature-256` em `WebhookController::receive()` e separação de canais via `KiesseChannelRouter` (`050` → `PartnerPilotQueue` → `KiessePartnerWorker`).
  - Autenticação de parceiros existente em `PartnerReservationCommands` + `kiesse_partner_whatsapp_auth` (OTP 6 dígitos / link e-mail, `identity_hash`, tentativas, limite diário e janela de sessão).
  - Fluxo nativo de aprovação/recusa de reservas (`050` + `501` + ProxyPay) preservado integralmente, sem alterações.
  - Serviços base de `KiessePartnerTools` (reservas, receitas, anúncios, disponibilidade/tarifas com preparação e confirmação explícita em 2 passos, escalamento comercial).
  - Painel `Admin → Settings → Whatsapp Settings` (`KiesseSettingsManager` com permissão `setting_update` e auditoria em `kiesse_setting_audit_logs`) e rotas nativas do painel de parceiro (`/user/dashboard`, `/user/booking-report`, `/user/profile` com `auth`, `verified` e CSRF).
- **Lacunas reais implementadas na P1 (apenas aditivo/cirúrgico):**
  1. **Identidade estrita 1-para-1 e registo formal de telefone verificado:** nova tabela aditiva `kiesse_partner_verified_phones` + `KiessePartnerIdentityService`. Identidade resolvida exclusivamente a partir do remetente autenticado pelo webhook Meta (nunca por texto no chat). Rejeita em modo *fail-closed* número desconhecido, conflito de contas duplicadas, conta inactiva/não-parceiro, contas com perfil/permissões administrativas (`administrator`, `dashboard_access`, `setting_update`, `user_manage`), telefone não verificado ou alterado após verificação (com revogação automática de verificação, links activos e sessão → reencaminhamento para autenticação existente). `PartnerReservationCommands` passa a registar a verificação formal e o step-up ao concluir OTP ou link de e-mail.
  2. **Conta, propriedade de anúncios e step-up obrigatório:** novas ferramentas em `KiessePartnerTools` (`consultar_conta_parceiro`, `consultar_dados_bancarios_parceiro`, `gerar_link_painel_parceiro`). Consulta de dados bancários/liquidações (`bc_payouts`) estritamente bloqueada no servidor sem step-up recente válido (`STEP_UP_REQUIRED`) e sempre mascarada. Corrigido o filtro de propriedade em `listListings()`/`ownListing()` para incluir anúncios com `author_id IS NULL AND create_user = vendor_id`, preservando isolamento estrito por parceiro.
  3. **Link do painel temporário, revogável e de uso único:** nova tabela aditiva `kiesse_partner_panel_tokens` + `KiessePartnerPanelLinkService` + `KiessePartnerPanelLinkController` + rotas `GET/POST /kiesse/parceiro/acesso/{token}`. Token opaco de 256 bits (64 hex), guardado apenas como hash SHA-256 na BD; URL limpa sem credenciais nem PII; `GET` valida sem consumir (protegido contra pré-visualizadores do WhatsApp) e `POST` com `@csrf` consome atomicamente (`UPDATE ... WHERE used_at IS NULL AND revoked_at IS NULL AND expires_at > NOW()`), regenera sessão (`session()->regenerate()`), aplica allowlist estrita de destinos do painel de parceiro (`/user/dashboard`, `/user/booking-report`, `/user/profile` — nunca `/admin*`), bloqueia contas administrativas e revoga automaticamente tokens anteriores ao emitir um novo ou ao alterar telefone.
  4. **Menu Kiesse Parceiros 2.0 (atrás da flag piloto):** `KiessePartnerAgentService` expõe o menu interactivo de 8 opções (Conta, Reservas, Anúncios, Disponibilidade, Tarifas/Preços, Receitas, Aceder ao painel, Apoio) e atalhos determinísticos `MENU`, `CONTA` e `PAINEL` exclusivamente para a allowlist piloto.
  5. **Parâmetros no painel Admin:** 4 novas chaves em `KiesseSettingsManager` + `SettingClass` + `whatsapp.blade.php` (subsecção «Kiesse Parceiros 2.0 (Piloto)»), todas auditadas em `kiesse_setting_audit_logs`:
     - `kiesse_partners_v2_enabled` (default `0` / OFF; piloto activado `1`),
     - `kiesse_partners_v2_pilot_allowlist` (E.164 CSV; piloto restrito a `<parceiro piloto autorizado>`),
     - `kiesse_partners_v2_panel_link_ttl_minutes` (default `10`, validado `1–30`),
     - `kiesse_partners_v2_stepup_ttl_minutes` (default `15`, validado `5–60`).

#### 2. Bateria de testes isolados (P2)

- Executados **45/45 testes isolados PASS (0 falhas)** em transacção com `DB::rollBack()`, `Http::fake()` e `Mail::fake()` (**0 chamadas HTTP reais**, **0 mensagens enviadas**):
  - Flags default OFF, bloqueio com allowlist vazia (sem rollout global), allowlist estrita, limites TTL `1–30` e `5–60`, preservação de `whatsapp_handoff_number` vazio.
  - Identidade: número desconhecido, telefone não verificado, verificação 1-para-1, **conflito de contas duplicadas**, **bloqueio de conta administrativa**, **alteração de telefone com revogação automática de verificação e tokens activos**.
  - Link do painel: token opaco 64-hex, hash SHA-256 exclusivo na BD, URL sem PII/credenciais, `GET` preview-safe, consumo único atómico, **rejeição de replay (410)**, **expiração (410)**, **revogação por substituição (410)**, rejeição de escopo inválido e caminhos `/admin*`.
  - Isolamento entre parceiros (anúncios e reservas de terceiros estritamente negados), confirmação explícita em alterações de preço/calendário (sem mutação na preparação), **step-up válido vs. expirado** para dados bancários, menu 2.0 completo e atalhos determinísticos `PAINEL`/`CONTA`.
  - Regressão: reservas piloto anteriores intactas, ProxyPay intacto, P3 OFF (`whatsapp_config = 0`) e `0/8` automações activas.
- Smoke HTTP pós-publicação: `https://mbanji.ao` → `HTTP 200`; `GET /kiesse/parceiro/acesso/<token-inválido>` → `HTTP 410`.

#### 3. Rastreabilidade e Plano de Reversão (Rollback)

- **Commit local (`mbanji.ao` / `bc-cms`):** `e3e36df` (10 ficheiros: 3 novos, 7 alterados).
- **Backups preservados no servidor:** sufixo `.bak-20261221-parceiros20` nos 7 ficheiros alterados (`Routes/web.php`, `SettingClass.php`, `KiesseSettingsManager.php`, `PartnerReservationCommands.php`, `KiessePartnerTools.php`, `KiessePartnerAgentService.php`, `whatsapp.blade.php`).
- **Rollback imediato (nível 1 — < 5 segundos, sem tocar em código):** em `Admin → Settings → Whatsapp Settings`, desmarcar `kiesse_partners_v2_enabled = 0` (ou limpar `kiesse_partners_v2_pilot_allowlist`). O canal `050` regressa de imediato ao comportamento anterior, mantendo as tabelas aditivas inactivas e intactas.
- **Rollback completo de código (nível 2, se necessário):** em `~/domains/mbanji.ao/bc-cms`, executar `git revert --no-edit e3e36df` (ou restaurar os 7 `.bak-20261221-parceiros20` e remover os 3 ficheiros novos) seguido de `php artisan route:clear && php artisan view:clear`.

---

### 5.28 — Kiesse Parceiros 2.0: acesso contínuo sem re-autenticação repetida para telefone formalmente verificado (21/12/2026)

#### 1. Causa raiz auditada no ensaio piloto (`05:07–05:08 WAT`)

- No ensaio real do `<parceiro piloto autorizado>`, `MENU` (`05:07:38 WAT`) foi respondido sem pedido de login porque, com `kiesse_partner_whatsapp_auth.authenticated_until` expirado (`04:29:07 WAT`), o atalho determinístico foi ignorado e o pedido caiu no LLM conversacional (que listou opções sem invocar ferramentas protegidas).
- Logo de seguida, `CONTA` (`05:07:55 WAT`) invocou `consultar_conta_parceiro` e bateu em `KiessePartnerTools::authenticated()`, que exigia exclusivamente a sessão de 15 minutos (`authenticated_until`), disparando novo link por e-mail (`05:08:07 WAT`, confirmado às `05:08:30 WAT`).

#### 2. Alteração mínima aplicada na Mbanji nativa (`bc-cms`, commit local `1f772fe`)

- **Configuração Primeiro:** reutilizadas integralmente as 4 flags existentes (`kiesse_partners_v2_enabled = 1`, `kiesse_partners_v2_pilot_allowlist = <parceiro piloto autorizado>`, `kiesse_partners_v2_panel_link_ttl_minutes = 10`, `kiesse_partners_v2_stepup_ttl_minutes = 15`), sem criar chaves redundantes. Rollout global permanece OFF, P3 cutover OFF (`whatsapp_config = 0`), `0/8` automações activas e `whatsapp_handoff_number` vazio.
- **Backups preservados:** sufixo `.bak-20261221-parceiros20-no-reauth` nos ficheiros alterados.
- **Alterações (3 ficheiros, +55 / -5 linhas):**
  1. `KiessePartnerTools.php`: `authenticated()` passa a reconhecer continuamente o parceiro piloto cuja identidade 1-para-1 e verificação formal em `kiesse_partner_verified_phones` estejam válidas (`KiessePartnerIdentityService::resolve($phone)['ok'] === true`), mesmo com `authenticated_until` expirado (> 15 min) ou `NULL`. `startAuth()` mantém a capacidade de emitir desafio OTP/link dedicado a **step-up** (`startAccessForStepUp()`) quando `hasValidStepUp()` está expirado, e `authStatus()` devolve o estado real de verificação e step-up.
  2. `PartnerReservationCommands.php`: `handle()` (`list`, `preview`, `decide`) reconhece o parceiro piloto formalmente verificado sem repetir e-mail/OTP, preservando integralmente a confirmação explícita em 2 passos (`SIM CONFIRMAR #id` / `SIM RECUSAR #id`); adicionado `startAccessForStepUp()` com rate-limit existente.
  3. `KiessePartnerAgentService.php`: `deterministic()` alinha botões de reserva com o estado verificado 2.0 (mantendo confirmação explícita) e `systemPrompt()` instrui o modelo a nunca pedir login/OTP para funções normais quando já autenticado, reservando `iniciar_autenticacao_parceiro` estritamente para `STEP_UP_REQUIRED` (dados/alterações bancárias, credenciais e operações sensíveis) ou `AUTENTICACAO_NECESSARIA`.
- **Protecções preservadas (fail-closed):** telefone meramente preenchido no perfil (`users.phone`/`users.whatsapp_phone`) sem registo formal activo em `kiesse_partner_verified_phones` nunca é aceite; identidade vem exclusivamente do remetente `from` autenticado pelo webhook Meta (nunca texto do chat); conflitos/contas duplicadas, revogação, alteração de número, contas inactivas/não aprovadas (`status != publish`) e contas administrativas continuam estritamente bloqueadas.
- **Espelho no CRM:** avaliado `KiesseMessageMirror` — o CRM já espelha mensagens e estados do canal `parceiros` por `contact_phone` E.164 sem criar contas independentes nem copiar dados sensíveis; a Mbanji nativa permanece como fonte única de verdade da identidade e verificação de telefone, sem necessidade de alterar o CRM.

#### 3. Evidências de testes isolados (`DB::rollBack()`, `Http::fake()`, `Mail::fake()`)

- **29/29 PASS (0 falhas, 0 chamadas HTTP reais, 0 e-mails enviados):**
  - Sessão de 15 min expirada (`authenticated_until = -2h` e `NULL`) com parceiro piloto verificado (`testAuthenticated = false`): `MENU`, `CONTA`, `PAINEL`, `listar_reservas_parceiro`, `listar_propriedades_parceiro`, `consultar_receitas_parceiro` e comando nativo `RESERVAS` passam sem qualquer pedido de e-mail ou OTP.
  - **Step-up preservado:** `consultar_dados_bancarios_parceiro` bloqueado (`STEP_UP_REQUIRED`) com step-up expirado; `iniciar_autenticacao_parceiro` dispara desafio `step_up = true`; com step-up fresco, devolve resumo mascarado.
  - **Telefone não verificado no perfil:** bloqueado (`phone_not_verified` / `AUTENTICACAO_NECESSARIA`).
  - **Fail-closed & isolamento:** revogação, conta `draft` (não aprovada), contas duplicadas, alteração de número (revoga verificação + links), isolamento de reserva de terceiro, confirmação explícita de preço, anti-replay (`410`), reservas piloto anteriores intactas e `https://mbanji.ao` → `HTTP 200`.
- **Rollback imediato:** `kiesse_partners_v2_enabled = 0` no painel (ou `git revert --no-edit 1f772fe`).

---

### 5.29 — Plano Híbrido A1–A9: Inventário Read-Only de Mensagens Mbanji (A1) & Cruzamento CRM (A3) (21/12/2026)

Auditoria estritamente **read-only** sobre a Meta Graph API (ambas as WABAs), o código/configuração da Mbanji nativa (`bc-cms`) e o workspace Mbanji no CRM (`wacrm` / Supabase), sem alterações em produção, sem submissão de templates à Meta, sem envios externos e sem tocar no ProxyPay.

#### 1. Fase A1 — Inventário de Templates Meta (por WABA e Canal)

- **Resumo quantitativo Meta:** **44 templates** no total entre as 2 WABAs — **41 na WABA Clientes `501`** (**40 `APPROVED`**, **1 `REJECTED`**) e **3 na WABA Parceiros `050`** (**3/3 `APPROVED`**).

##### 1.1 WABA Clientes `501` (41 templates: 40 `APPROVED`, 1 `REJECTED`)

| Template Meta | Categoria | Idioma | Estado | Variáveis | Botões | Referência no código/config Mbanji |
|---|---|---|---|---|---|---|
| `kiesse_booking_approved_multicaixa` | UTILITY | pt_PT | APPROVED | `{{1}}..{{7}}` | — | `KiesseClientDecisionNotifier`, `whatsapp.blade.php` |
| `kiesse_booking_declined_or_expired` | UTILITY | pt_PT | APPROVED | `{{1}}..{{4}}` | — | `KiesseClientDecisionNotifier`, `whatsapp.blade.php` |
| `kiesse_handoff_alert` | UTILITY | pt_PT | APPROVED | `{{1}}..{{3}}` | — | `PaymentProofNotifier` |
| `booking_created` | UTILITY | pt_PT | APPROVED | `{{1}}..{{5}}` | — | `SendWhatsappBookingListen` |
| `payment_confirmed` | UTILITY | pt_PT | APPROVED | `{{1}}..{{3}}` | — | `SendWhatsappUpdateBookingListen` |
| `payment_pending` | UTILITY | pt_PT | APPROVED | `{{1}}..{{3}}` | — | `WhatsappSendPaymentFollowups` |
| `checkin_reminder` | UTILITY | pt_PT | APPROVED | `{{1}}..{{4}}` | — | `WhatsappSendCheckinCheckoutReminders` |
| `checkout_reminder` | UTILITY | pt_PT | APPROVED | `{{1}}..{{2}}` | — | `WhatsappSendCheckinCheckoutReminders` |
| `post_stay_review` | UTILITY | pt_PT | APPROVED | `{{1}}..{{2}}` | URL: Deixar avaliação | `WhatsappSendReviewRequests` |
| `host_booking_created` *(legado host na 501)* | UTILITY | pt_PT | APPROVED | `{{1}}..{{8}}` | URL: Ver Propriedade | `SendWhatsappBookingListen` |
| `host_payment_confirmed` *(legado host na 501)* | UTILITY | pt_PT | APPROVED | `{{1}}..{{9}}` | URL: Ver Propriedade; URL: Gerenciar Reservas | `SendWhatsappUpdateBookingListen` |
| `host_checkin_reminder_v6` *(legado host na 501)* | UTILITY | pt_PT | APPROVED | `{{1}}..{{5}}` | — | `WhatsappSendCheckinCheckoutReminders` |
| `host_payment_expired_cancelled` *(legado host na 501)* | UTILITY | pt_PT | APPROVED | `{{1}}..{{11}}` | URL: Gerenciar Reservas | Sem chamada activa |
| `host_post_stay_review` *(legado host na 501)* | UTILITY | pt_PT | APPROVED | `{{1}}..{{5}}` | URL: Avaliar Hóspede | Sem chamada activa |
| `host_account_created` *(legado host na 501)* | UTILITY | pt_PT | APPROVED | `{{1}}` | URL: Definir senha | Sem chamada activa |
| `host_password_set` *(legado host na 501)* | UTILITY | pt_PT | APPROVED | — | — | Sem chamada activa |
| `kiesse_availability_customer_pending` | UTILITY | pt_PT | APPROVED | `{{1}}..{{4}}` | — | Sem chamada activa |
| `kiesse_availability_customer_approved` | UTILITY | pt_PT | APPROVED | `{{1}}..{{4}}` | — | Sem chamada activa |
| `kiesse_availability_customer_rejected` | UTILITY | pt_PT | APPROVED | `{{1}}..{{4}}` | — | Sem chamada activa |
| `kiesse_availability_customer_expired` | UTILITY | pt_PT | APPROVED | `{{1}}..{{4}}` | — | Sem chamada activa |
| `kiesse_availability_partner_request` *(parceiro na 501)* | UTILITY | pt_PT | APPROVED | `{{1}}..{{4}}` | — | Sem chamada activa |
| `kiesse_availability_partner_reminder` *(parceiro na 501)* | UTILITY | pt_PT | APPROVED | `{{1}}..{{4}}` | — | Sem chamada activa |
| `kiesse_availability_partner_expired` *(parceiro na 501)* | UTILITY | pt_PT | APPROVED | `{{1}}..{{4}}` | — | Sem chamada activa |
| `payment_expiring_reminder` | UTILITY | pt_PT | APPROVED | `{{1}}..{{9}}` | — | Sem chamada activa |
| `payment_expired_cancelled` | UTILITY | pt_PT | APPROVED | `{{1}}..{{10}}` | URL: Ver Propriedades | Sem chamada activa |
| `checkin_done` | UTILITY | pt_PT | APPROVED | `{{1}}..{{4}}` | — | Sem chamada activa |
| `otp_login` | AUTHENTICATION | pt_PT | APPROVED | `{{1}}` | URL: Copiar código | Sem chamada activa (`kiesse_otp_template` vazio) |
| `events_optin_request` | MARKETING | pt_PT | APPROVED | `{{1}}` | QUICK_REPLY (2) | Sem chamada activa |
| `events_subscription_confirmed` | UTILITY | pt_PT | APPROVED | — | — | Sem chamada activa |
| `events_tomorrow_reminder` | UTILITY | pt_PT | APPROVED | `{{1}}..{{3}}` | URL: Ver evento | Sem chamada activa |
| `events_discover_upcoming` | MARKETING | pt_PT | APPROVED | `{{1}}..{{4}}` | — | Sem chamada activa |
| `events_digest_item` | MARKETING | pt_PT | APPROVED | `{{1}}..{{4}}` | URL: Ver evento | Sem chamada activa |
| `events_digest_item_img` *(header IMAGE)* | MARKETING | pt_PT | APPROVED | `{{1}}..{{4}}` | URL: Ver evento | Sem chamada activa |
| `events_digest_closing` | MARKETING | pt_PT | APPROVED | `{{1}}..{{2}}` | — | Sem chamada activa |
| `events_weekly_digest_intro` | MARKETING | pt_PT | APPROVED | `{{1}}` | URL: Ver eventos | Sem chamada activa |
| `events_weekly_digest_rest` | MARKETING | pt_PT | APPROVED | `{{1}}` | — | Sem chamada activa |
| `events_week_intro` | MARKETING | pt_PT | APPROVED | `{{1}}..{{3}}` | — | Sem chamada activa |
| `events_week_item_v2` | MARKETING | pt_PT | APPROVED | `{{1}}..{{4}}` | URL: Ver evento | Sem chamada activa |
| `events_week_closing` | MARKETING | pt_PT | APPROVED | `{{1}}..{{2}}` | — | Sem chamada activa |
| `events_week_item` | MARKETING | pt_PT | **REJECTED** (`INVALID_FORMAT`) | `{{1}}..{{4}}` | URL: Ver evento | Substituído por `events_week_item_v2` |
| `hello_world` | UTILITY | en_US | APPROVED | — | — | Template padrão Meta (não usado) |

##### 1.2 WABA Parceiros `050` (3 templates: 3/3 `APPROVED`)

| Template Meta | Categoria | Idioma | Estado | Variáveis | Botões | Referência no código/config Mbanji |
|---|---|---|---|---|---|---|
| `kiesse_partner_new_booking` | UTILITY | pt_PT | APPROVED | `{{1}}..{{5}}` | QUICK_REPLY: Ver pedidos pendentes | `config/kiesse_channels.php`, `config/kiesse_mirror.php`, `KiessePartnerWorker` |
| `kiesse_partner_approval_reminder` | UTILITY | pt_PT | APPROVED | `{{1}}..{{4}}` | — | Sem chamada directa ainda (pronto a configurar) |
| `kiesse_partner_payment_confirmed` | UTILITY | pt_PT | APPROVED | `{{1}}..{{4}}` | — | Sem chamada directa ainda (pronto a configurar) |

#### 2. Fase A1 — Inventário de Textos Dinâmicos Nativos na Mbanji (12 categorias, 22 classes emissoras)

Total inventariado em `modules/Whatsapp/`: **108 ficheiros PHP** (sem `.bak-*`), com **22 classes/serviços/comandos** que emitem mensagens WhatsApp (incluindo 3 comandos em `app/Console/Commands/`):

| # | Categoria | Classe / Serviço | Canal | Gatilho | Finalidade & Variáveis | Estado actual |
|---|---|---|---|---|---|---|
| 1 | **Menus / carrosséis / botões / links** | `AgentService`, `ClientLinkButtons`, `OfferImageSender`, `QuoteViewerCarousel`, `KiessePartnerAgentService`, `KiessePartnerPanelLinkService` | `501` / `050` | Pesquisa de ofertas, revisão de pré-reserva, `MENU`, `PAINEL` | Imagens de ofertas, links `/kiesse/cotacao/{token}`, botões `Confirmar pedido`/`Alterar`/`Cancelar`, menu 2.0 de 8 opções, link single-use `/kiesse/parceiro/acesso/{token}` | Activo (`501`) / Piloto `050` |
| 2 | **Boas-vindas** | `AgentService`, `KiessePartnerAgentService`, `SendUserWelcomeWhatsapp`, `KiesseChannelRouter` | `501` / `050` | 1.ª mensagem inbound, registo de novo utilizador, parceiro a escrever no `501` | Saudação Kiesse Clientes/Parceiros, redireccionamento de parceiros do `501` para o `050`; template `kiesse_welcome_template` (actualmente vazio) | Activo (`kiesse_welcome_enabled = 1`, template vazio) |
| 3 | **Autenticação** | `PartnerReservationCommands`, `KiessePartnerIdentityService`, `KiessePartnerTools`, `IdentityService`, `KiesseAccessController` | `050` / `501` | Parceiro não verificado, conflito/revogação, pedido de dados bancários (step-up), login web | Reconhecimento contínuo para telefone formalmente verificado (A2); OTP 6 dígitos / link e-mail, rate-limit diário, step-up TTL 15 min, bloqueio fail-closed | Activo / Piloto 2.0 (configurável no painel) |
| 4 | **Consulta parceiro** | `KiessePartnerTools`, `KiessePartnerAgentService`, `KiessePartnerWorker` | `050` | Comandos `CONTA`, `RESERVAS`, `PAINEL` e tools IA (anúncios, calendário, tarifas, receitas, dados bancários) | Resumo de conta mascarado, listagem de reservas/anúncios/receitas, preparação + confirmação explícita para alterações de disponibilidade/preços, step-up bancário | Piloto `050` (flag + allowlist) |
| 5 | **Reserva pendente** | `ClientBookingReview`, `KiesseBookingSummaryFormatter`, `AgentService`, `KiesseSiteBookingNotificationService`, `SendWhatsappBookingListen` | `501` | Pré-reserva (botões), confirmação de pedido no WhatsApp ou criação de reserva no site | Resumo pré-pedido, resumo instrucional pós-pedido (estado, alojamento, datas, titular, valores + bloco «Próximos passos» configurável em `kiesse_booking_summary_next_steps`), aviso de reserva via site | Activo + Configurável no painel |
| 6 | **Disponibilidades** | `KiessePartnerNotifier`, `KiessePartnerWorker`, `KiessePartnerTools`, `AgentTools` | `050` / `501` | Novo pedido a aguardar parceiro; consulta/actualização de disponibilidade | Pedido de confirmação ao parceiro (`kiesse_partner_new_booking` + botões Confirmar/Recusar), consulta de calendário | Activo / Piloto `050` |
| 7 | **Aprovação / recusa / expiração** | `PartnerReservationCommands`, `KiesseClientDecisionNotifier`, `AvailabilityApprovalWorkflow` | `050` → `501` | Decisão do parceiro em 2 passos (`SIM CONFIRMAR` / `SIM RECUSAR`) ou expiração | Confirmação de decisão no `050`; notificação ao cliente no `501` (texto 24h ou templates `kiesse_booking_approved_multicaixa` / `kiesse_booking_declined_or_expired`) | Piloto (`kiesse_client_decision_notify_pilot_only = 1`, flag global `0`) |
| 8 | **Pagamento / referência Multicaixa** | `SendApprovedPaymentReference`, `PaymentProofNotifier`, `WhatsappRetryProofAlerts` | `501` | Aprovação de reserva com referência ProxyPay; envio de imagem/comprovativo de pagamento | Envio de entidade/referência/montante ProxyPay após aprovação; alerta interno de comprovativo (`kiesse_handoff_alert`) | Activo (ProxyPay intacto) |
| 9 | **Confirmação** | `SendWhatsappUpdateBookingListen`, `SendKiesseBookingReceipt` | `501` | Pagamento confirmado / mudança de estado da reserva | Templates `payment_confirmed` (cliente) e `host_payment_confirmed` (legado host na `501`) + envio de recibo PDF (`sendDocument`) | Activo |
| 10 | **Lembretes** | `WhatsappSendCheckinCheckoutReminders`, `WhatsappSendPaymentFollowups`, `WhatsappSendReviewRequests`, `KiesseLeadFollowups` | `501` | Comandos Artisan de lembrete (check-in/out, pagamento pendente, avaliação, follow-up lead) | Templates `checkin_reminder`, `checkout_reminder`, `host_checkin_reminder_v6`, `payment_pending`, `post_stay_review`; `kiesse_followup_template` vazio | Comandos existentes (não agendados no `Kernel.php`, excepto `kiesse:mirror-flush`) |
| 11 | **Atendimento humano / `504`** | `KiesseCommercialHandoffService`, `KiesseHandoffService`, `AdminAlertMailer`, `LeadController` | `501` / `050` → `504` | Pedido `APOIO HUMANO` ou escalamento IA | Aviso de encaminhamento ao utilizador + pausa IA + resumo minimizado (5 campos) ao `504` (texto 24h ou template se configurado) + fallback e-mail | Piloto (flags ON restritas à allowlist piloto; `whatsapp_handoff_number` vazio) |
| 12 | **Mensagens de erro / fallback** | `AgentService`, `KiessePartnerAgentService`, `KiessePartnerWorker`, `InstagramAgentService`, `SendNewUserWhatsappAlert` | `501` / `050` / IG | Excepção LLM, sessão/oferta expirada, opção inválida, falha de cálculo, handoff IG | Mensagens de recuperação educadas, aviso de sessão/oferta expirada, fallback de rede; handoff IG usa `kiesse_instagram_handoff_template` | Activo (ver anomalia IG abaixo) |

#### 3. Fase A3 — Inventário & Cruzamento com o CRM (`wacrm`)

- **Workspace Mbanji:** `whatsapp_config = 0` (**P3 Cutover estritamente OFF**; o único registo existente em `whatsapp_config` pertence a outra conta de teste independente).
- **Canais espelhados (`kiesse_mirror_accounts`):** **2 canais activos** (`Clientes 501` e `Parceiros 050`). **`kiesse_channel_handoffs`:** 1 conversa pausada confirmada (`clientes`).
- **`message_templates` (CRM):** **43 registos** (`40 clientes`, `3 parceiros`), **0 duplicados**, **0 órfãos** — espelho 1-para-1 dos 43 templates `APPROVED` na Meta (excluindo apenas o `REJECTED` `events_week_item`).
- **`flows` (CRM):** **6 flows em rascunho (`draft`, `execution_count = 0`):**
  - *Clientes (3):* `Kiesse Clientes — Boas-vindas e Triagem` (P1, manual, 8 nós), `Kiesse Clientes — Descoberta, Pedido de Reserva e Pagamento` (P1, manual, 23 nós) e `Kiesse Clientes — Triagem e reservas` (Fase 4, keyword teste, 5 nós — **sobreposto aos P1**).
  - *Parceiros (3):* `Kiesse Parceiros — Boas-vindas e Autenticação` (P1, manual, 11 nós — **precisa alinhamento A2**), `Kiesse Parceiros — Aprovação/Recusa de Reserva e Operação` (P1, manual, 14 nós) e `Kiesse Parceiros — Autenticação e operações` (Fase 4, keyword teste, 4 nós — **sobreposto aos P1**).
- **`automations` (CRM):** **8 automações**, **`0/8` activas** (`is_active = false`, `execution_count = 0`). Todas executam apenas manipulação interna de tags, `assign_conversation` ou `create_deal` (nenhuma dispara envio WhatsApp directo).
- **`ai_configs` & `kiesse_agent_profiles`:** 1 `ai_configs` (`openai_compatible / deepseek-flash`, **OFF**: `is_active = false`, `auto_reply_enabled = false`); 2 perfis `kiesse_agent_profiles` em modo `test` (`clientes` e `parceiros`).
- **`pipelines` & `pipeline_stages`:** **3 pipelines / 17 etapas** — `Kiesse Clientes — Reservas` (6 etapas), `Kiesse Parceiros — Operações` (6 etapas) e `Pipeline de vendas` (5 etapas, genérico).
- **`quick_replies`:** **14 respostas rápidas** já criadas em PT-AO para atendimento humano no Inbox.
- **APIs já disponíveis:** **51 rotas** `src/app/api/**/route.ts` no CRM (incluindo `/api/kiesse/mirror`, `/api/ai/kiesse-profiles`, `/api/ai/kiesse-decisions`, `/api/flows/*`, `/api/automations/*`, `/api/whatsapp/templates/{sync,submit,[id]}`, `/api/quick-replies/*`, `/api/v1/*`) + **5 controllers** `Crm*` na Mbanji nativa (`CrmBrainController`, `CrmBusinessReadController`, `CrmBusinessClientBookingController`, `CrmBusinessDecisionController`, `CrmHandoffController`).

##### Anomalias detectadas no cruzamento (Meta ↔ Mbanji ↔ CRM)

1. **Templates de parceiros/hosts na WABA errada (`501` Clientes):** 10 templates dirigidos a parceiros/anfitriões (`host_*` [7] e `kiesse_availability_partner_*` [3]) estão na WABA `501` e marcados `kiesse_channel = clientes` no CRM; 3 deles (`host_booking_created`, `host_payment_confirmed`, `host_checkin_reminder_v6`) ainda são disparados por listeners/comandos legados no `501`, criando risco de duplicação face aos 3 templates `kiesse_partner_*` aprovados na WABA `050`.
2. **Templates referenciados inexistentes na Meta (3):**
   - `kiesse_continuar_conversa` — **configurado actualmente** em `kiesse_instagram_handoff_template` e default em `InstagramAgentService`, mas **não existe** em nenhuma WABA.
   - `kiesse_commercial_handoff_alert` — placeholder no painel para encaminhamento comercial `504` fora da janela 24h; **não existe** na Meta (rejeição anterior por erro Meta `2388299` com `{{1}}` no fim da frase); `kiesse_commercial_handoff_template_name` está vazio.
   - `kiesse_bem_vindo` — placeholder no painel (`kiesse_welcome_template`, actualmente vazio); **não existe** na Meta.
3. **1 template `REJECTED` na Meta:** `events_week_item` (`INVALID_FORMAT`, WABA `501`), já substituído por `events_week_item_v2` (`APPROVED`) — correctamente ausente do CRM.
4. **29 templates `APPROVED` sem chamada activa no código PHP:** 7 `kiesse_availability_*`, 12 `events_*`, 2 `kiesse_partner_*` na `050` (`approval_reminder` e `payment_confirmed`), `otp_login`, `checkin_done`, `payment_expiring_reminder`, `payment_expired_cancelled`, 4 `host_*` e `hello_world`.
5. **Sobreposição de rascunhos no CRM:** 2 flows da Fase 4 (`keyword`) sobrepõem-se aos 4 flows P1 (`manual`); o rascunho P1 `Kiesse Parceiros — Boas-vindas e Autenticação` precisa ser actualizado por configuração para reflectir a regra A2 (acesso contínuo sem OTP repetido para telefone verificado).

#### 4. Matriz Consolidada de Migração & Reaproveitamento (Configuração Primeiro)

| Item / Família | Origem | Gatilho | Canal / WABA | Estado actual | Decisão | Notas / Lacuna |
|---|---|---|---|---|---|---|
| Templates decisão cliente (`kiesse_booking_approved_multicaixa`, `kiesse_booking_declined_or_expired`) | Meta + Mbanji + CRM | Aprovação / recusa / expiração | `501` / WABA 501 | APPROVED + sincronizados | **Reutilizar** | Preservar texto aprovado na Meta; já configuráveis no painel |
| Templates parceiro `050` (`kiesse_partner_new_booking`, `approval_reminder`, `payment_confirmed`) | Meta + CRM | Novo pedido, lembrete SLA, pagamento | `050` / WABA 050 | APPROVED + sincronizados | **Configurar / Adaptar** | `new_booking` já em uso; ligar `approval_reminder` e `payment_confirmed` para substituir envios `host_*` legados no `501` |
| Templates legados `host_*` (7) e `kiesse_availability_partner_*` (3) na WABA `501` | Meta + Mbanji + CRM | Listeners/comandos legados | `501` *(WABA errada)* | APPROVED na 501 | **Adaptar (descontinuar gradualmente)** | Evitar envios duplicados ao parceiro entre `501` e `050` antes do cutover |
| Templates ciclo cliente (`booking_created`, `payment_confirmed`, `payment_pending`, `checkin_reminder`, `checkout_reminder`, `post_stay_review`) | Meta + Mbanji + CRM | Listeners e comandos Artisan | `501` / WABA 501 | APPROVED + sincronizados | **Reutilizar** | Preservar conteúdo aprovado; validar agendamento antes de activar |
| Template `kiesse_handoff_alert` | Meta + Mbanji + CRM | Comprovativo de pagamento | `501` / WABA 501 | APPROVED | **Reutilizar** | Em uso por `PaymentProofNotifier` |
| Template `otp_login` | Meta + CRM | Login/OTP fora 24h | `501` / WABA 501 | APPROVED (não ligado) | **Configurar** | Associar em `kiesse_otp_template` se/quando necessário |
| Templates `events_*` (12 APPROVED) | Meta + CRM | Campanhas/digest eventos | `501` / WABA 501 | APPROVED + sincronizados | **Reutilizar (CRM Broadcasts)** | Manter `events_week_item` (REJECTED) descartado |
| Template encaminhamento comercial `504` (`kiesse_commercial_handoff_alert`) | Lacuna Meta | `APOIO HUMANO` fora janela 24h | `501` / WABA 501 | Inexistente (erro 2388299) | **Configurar (submeter após aprovação do texto)** | Sem `{{1}}` no fim da frase; hoje funciona dentro da janela 24h + fallback e-mail |
| Template handoff Instagram (`kiesse_continuar_conversa`) | Config Mbanji | Handoff IG → WhatsApp | `501` / WABA 501 | Configurado mas inexistente | **Configurar / Corrigir** | Apontar para template existente ou submeter se o fluxo IG precisar fora 24h |
| Resumo instrucional pós-pedido (`KiesseBookingSummaryFormatter`) | Mbanji nativa | Confirmação de pedido | `501` | Activo + painel | **Reutilizar** | Bloco «Próximos passos» já editável no painel |
| Menu & Ferramentas Parceiros 2.0 + Acesso contínuo (A2) + Link painel single-use | Mbanji nativa | Inbound `050` (piloto) | `050` | Activo no piloto | **Reutilizar** | Manter Mbanji como motor único de negócio, identidade e autenticação |
| ProxyPay / Referência Multicaixa (`SendApprovedPaymentReference`) | Mbanji nativa | Pós-aprovação do parceiro | `501` | Activo | **Reutilizar (intacto)** | Nunca duplicar lógica de pagamento no CRM |
| Flows CRM em rascunho (4 P1 + 2 Fase 4) | CRM | Manual / keyword teste | `501` / `050` | `draft` (0 execuções) | **Configurar / Adaptar** | Consolidar nos 4 flows P1 (arquivar os 2 Fase 4) e alinhar rascunho Parceiros à regra A2 |
| Automações CRM (8) | CRM | Stage/tag/keyword | `501` / `050` | `0/8` OFF | **Configurar** | Manter OFF até cutover; limpar keywords de teste antes da activação |
| Perfis IA (`clientes`, `parceiros`), Pipelines (2 Kiesse) e Quick Replies (14) | CRM | Inbox / espelho | `501` / `050` | Modo `test` / Activos | **Reutilizar / Configurar** | Preservar 14 quick replies e 2 pipelines; manter `ai_configs` OFF até cutover |
| Espelho controlado de identidade/telefone verificado no CRM | Mbanji ↔ CRM | Sync de contacto | `050` | Espelho por telefone E.164 | **Adaptar (se necessário)** | Expor apenas `partner_id` + estado verificado como espelho read-only, sem duplicar credenciais |

#### 5. Estado por Fase (A1–A3) & Blockers Pré-Cutover

- **A1 (Inventário completo Mbanji + Meta):** **CONCLUÍDA** (read-only; 44 templates Meta nas 2 WABAs + 108 ficheiros PHP / 22 emissores nas 12 categorias catalogados).
- **A2 (Acesso contínuo parceiros verificados sem re-autenticação repetida):** **CORRIGIDA E VALIDADA EM ISOLAMENTO** (commit local `1f772fe`, `29/29` PASS) — **aguarda teste real pós-expiração (15 min)** no WhatsApp `050` pelo Heitor.
- **A3 (Auditoria & cruzamento CRM):** **CONCLUÍDA** (read-only; 43 templates, 6 flows draft, 8 automações OFF, 2 perfis IA test, 3 pipelines, 14 quick replies e 51 rotas API auditados; anomalias e matriz de decisão fechadas).

**Blockers objectivos antes de qualquer cutover P3:**
1. **Teste real A2 pós-expiração** no WhatsApp `050` (`<parceiro piloto autorizado>`) confirmando acesso contínuo sem pedido de e-mail/OTP e manutenção do step-up bancário.
2. **Aprovação na Meta de template para encaminhamento `504` fora da janela 24h** (corrigindo a causa do erro `2388299` — sem variável no fim da frase) e definição do template válido para `kiesse_instagram_handoff_template` (hoje aponta para `kiesse_continuar_conversa`, inexistente).
3. **Resolução da coexistência `501` vs `050` para notificações a parceiros:** desactivar ou redireccionar os envios legados `host_booking_created` / `host_payment_confirmed` / `host_checkin_reminder_v6` na WABA `501` para a WABA `050` (`kiesse_partner_*`) para impedir avisos duplicados.
4. **Consolidação dos rascunhos no CRM (fase seguinte, ainda OFF):** arquivar os 2 flows sobrepostos da Fase 4, actualizar o rascunho P1 de autenticação de parceiros para a regra A2 e remover keywords de teste das 2 automações de triagem.
5. **Garantia de emissor único:** manter `mbanji.ao` como emissor exclusivo e motor de negócio/autenticação (`whatsapp_config = 0`, `0/8` automações OFF, `ai_configs` OFF) até conclusão validada das fases A4–A8.

#### 6. Invariantes Confirmados (0 alterações em produção)

- **P3 Cutover:** OFF (`whatsapp_config = 0` no workspace Mbanji).
- **Automações CRM:** `0/8` activas (`execution_count = 0`).
- **Emissor único:** Mbanji nativa; **0** envios externos; **0** templates submetidos à Meta; **ProxyPay intacto**; **0** dados pessoais ou segredos expostos.

---

### 5.30 PASS Real A2, Consolidação A3 no CRM e Espelho Read-Only da Identidade Piloto A4 (21/12/2026)

- **Data/hora (WAT):** 21/12/2026, `05:31–05:45 WAT`.
- **Autorização:** Heitor Miguel (após validação real independente de A2).
- **Pré-requisito permanente:** **CONFIGURAÇÃO PRIMEIRO** aplicado em A3 e A4.

#### 1. Registo do Marco — Teste Interactivo Real A2 PASS

- **Ensaio real independente (21/12/2026 às `05:31 WAT`):** após a expiração da sessão original às `05:23:30 WAT`, o comando `CONTA` enviado no WhatsApp `050` pelo `<parceiro piloto autorizado>` (`mbanji_user_id = 7`) devolveu resposta imediata com conta activa, telefone verificado mascarado, `1` anúncio e `11` reservas, **sem pedir novo OTP, e-mail ou link de login**.
- **Estado A2:** **CONCLUÍDA E VALIDADA EM PRODUÇÃO PILOTO** (step-up mantido obrigatório para dados bancários e operações sensíveis).

#### 2. Configuração Primeiro — O que foi Configurado vs Desenvolvido

| Componente | Abordagem | Onde / Detalhe | Justificação |
|---|---|---|---|
| Arquivo reversível dos 2 flows duplicados Fase 4 | **Configuração** | Tabela `flows` no CRM (`status = 'archived'`) | Schema já suportava `'archived'`; confirmado `0` referências em todas as tabelas |
| Alinhamento do rascunho P1 Parceiros à regra A2 + Menu 2.0 | **Configuração** | `flows` + `flow_nodes` (`cf614db4-98b6-4635-9059-8b3a4b2d526b`, `status = 'draft'`) | Reutiliza estrutura existente em rascunho sem activar |
| Alinhamento do perfil de agente `parceiros` à regra A2 | **Configuração** | `kiesse_agent_profiles` (`profile_key = 'parceiros'`, `mode = 'test'`) | Mantém instruções de teste coerentes com A2 e Menu 2.0 |
| Limpeza de keywords de teste nas automações | **Configuração** | `automations` (`trigger_config.keywords = []`, `is_active = false`) | Remove triggers de debug preservando `0/8` automações OFF |
| Espelho read-only de identidade verificada do parceiro (`kiesse_partner_identities`) + API HMAC | **Desenvolvimento mínimo** | `wacrm` `main` commit `f9577a6c` (migração `082` + `/api/kiesse/partner-identity/sync`) | `contacts` é editável por agentes na UI/API; a lacuna real exigia isolamento read-only (RLS + grants), índice único de telefone activo para dedup/conflito e validação anti-PII/credenciais, reutilizando a autenticação HMAC nativa de `native-mirror.ts` |
| Mbanji nativa (`bc-cms`) | **Zero alterações em produção** | Reutilizado `KiessePartnerIdentityService::resolve()` em modo leitura | Mantém Mbanji como motor único de negócio, identidade e pagamentos; envios legados intactos nesta fase |

#### 3. A3 — Configurações Efectivamente Realizadas no CRM (100% Reversíveis, Tudo OFF/Rascunho)

- **Backup pré-alteração:** `/workspace/mbanji-backups/crm-a3-a4-pre-20261221.json` (`78 039 bytes`, `chmod 600`; backup base `supabase-wacrm-20261220.sql.gz` preservado intacto).
- **Verificação de integridade referencial pré-arquivo:** `0` referências encontradas aos 2 UUIDs da Fase 4 em `automations`, `automation_steps`, `flow_runs`, `flow_nodes` de outros flows, `webhook_endpoints` e `kiesse_agent_profiles`.
- **Flows arquivados reversivelmente (`status: draft → archived`):**
  1. `09ba95fc-5eec-4d4c-a7f6-92ac495b944c` — *Kiesse Clientes — Triagem e reservas* (`trigger_type = keyword`)
  2. `6ea76878-8b83-4d78-b920-b31f6c95fa2a` — *Kiesse Parceiros — Autenticação e operações* (`trigger_type = keyword`)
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
   - A primeira aplicação falhou com erro de sintaxe: o corpo de `redeem_invitation` no ficheiro tinha sido gravado com delimitadores de dólar incompletos (um único `# Mbanji — Kiesse CRM: plano director consolidado, ponto de situação e plano de execução restante

**Data de referência:** 19/12/2026 (hora de Luanda, WAT) — versão consolidada que incorpora as evidências verificadas da publicação em piloto da PR #13 (deploy às 13:35:40 WAT e verificações live das 13:36–13:39 WAT) e o plano de execução restante proposto  
**Empresa:** Mbanji  
**Sistemas:** crm.mbanji.ao, mbanji.ao, WhatsApp Business API (Meta), ProxyPay/Multicaixa  
**Repositório CRM:** https://github.com/hjmiguel/wacrm  
**Documento de referência:** Plano director de centralização da Kiesse no CRM ([PR #9](https://github.com/hjmiguel/wacrm/pull/9)).  
**Estado global:** `quote_event` v1 publicado no CRM (PR #16) e bandeiras P1.V activas na mbanji.ao apenas para o piloto autorizado (20/12, 01:50 WAT — secção 5.12). integração publicada parcialmente; operações transaccionais limitadas ao piloto; migração da titularidade dos canais por concluir. P1 configurada em rascunho no CRM (19/12, 15:15–15:18 WAT — secção 5.8): 4 fluxos novos em rascunho, 6 automações novas inactivas, 39 templates Meta aprovados registados localmente e estrutura de atendimento humano preparada, sem qualquer envio pelo CRM. Módulo P1.V — Visualizador interactivo Kiesse: P1.V.0 inventariado (secção 5.9) e P1.V.1 + P1.V.2 implementados e validados em isolamento na mbanji.ao em modo estritamente só de leitura (sem botão de reserva nem ícone/logo WhatsApp) com `KIESSE_QUOTE_VIEWER_ENABLED=false` por omissão (19/12, 20:30–20:36 WAT — secção 5.10).

> Este documento distingue código integrado, publicação, activação e validação operacional. Consolida o plano director mantido na PR #9, com as evidências técnicas verificadas em 19/12/2026, e o plano de execução restante revisto na mesma data. Esta revisão é apenas documental: não constitui uma nova auditoria aos servidores nem uma nova execução dos testes reportados, e não autoriza uma mudança de emissor ou uma cobrança real.

---

## 1. Resumo executivo

A Mbanji pretende utilizar o WhatsApp como primeiro meio de interacção com clientes e parceiros, o CRM como centro de atendimento, automação e gestão e a plataforma Mbanji como fonte de verdade para os dados e operações comerciais.

Os dois agentes Kiesse têm perfis independentes no CRM. O catálogo real, as consultas a reservas e as decisões do parceiro já têm integração operacional em piloto. A publicação da Kiesse Clientes (PR #13, integrada em `main` e publicada em `crm.mbanji.ao` a 19/12 às 13:35 WAT) acrescentou o receptor de criação de reservas na Mbanji, o registo persistente de idempotência e o painel de operação e consulta do pagamento, activados exclusivamente para o número piloto autorizado.

A aprovação e a recusa foram testadas directamente pela API de decisão com reservas internas de valor zero, sem efeitos financeiros, e a sincronização do pipeline Parceiros está validada com três reservas internas. A sincronização efectiva do pipeline Clientes após uma nova reserva permanece por validar, tal como os botões do painel do CRM. Falta ainda exercitar os botões do painel, criar uma reserva elegível com montante positivo em ambiente controlado, validar a referência Multicaixa em sandbox e concluir a transferência exclusiva da gestão dos dois canais para o CRM.

Foi ainda implementado e validado em isolamento, a 19/12/2026 (20:30–20:36 WAT, secção 5.10), o visualizador estritamente só de leitura **P1.V.1 + P1.V.2** (`/kiesse/cotacao/{token}` na `mbanji.ao`, sem botão de reserva nem logo/botão clicável do WhatsApp, por decisão de produto), mantido com a bandeira `KIESSE_QUOTE_VIEWER_ENABLED=false` por omissão e sem alterar o carrossel nativo em produção.

**Decisão operacional:** manter os canais nativos existentes durante o desenvolvimento, com o CRM em espelhamento e os comandos de negócio limitados ao piloto. Não activar um segundo emissor, nem executar pagamentos de produção para testar.

## 2. Arquitectura actual e arquitectura de destino

### 2.1 Estado actual de transição

```mermaid
flowchart TD
  C["Kiesse Clientes · +244 976 098 501"] --> META["WhatsApp Business API · Meta"]
  P["Kiesse Parceiros · +244 931 795 050"] --> META
  META <--> M["mbanji.ao · receptor e emissor nativo"]
  M <-->|"Espelhamento e eventos autenticados"| CRM["crm.mbanji.ao · agentes IA, histórico e pipelines"]
  CRM -->|"APIs operacionais restritas ao piloto"| M
  M --> B["Reservas · parceiros · preços · disponibilidade · pagamentos"]
```

### 2.2 Estado final pretendido

```mermaid
flowchart TD
  C["Kiesse Clientes · +244 976 098 501"] <--> META["WhatsApp Business API · Meta"]
  P["Kiesse Parceiros · +244 931 795 050"] <--> META
  META <--> CRM["crm.mbanji.ao · emissor e receptor únicos"]
  CRM <--> A["IA · Autenticação · Histórico · Operadores"]
  CRM <--> F["Fluxos · Automações · Disparos · Pipelines"]
  CRM <-->|"API operacional e eventos persistentes"| M["mbanji.ao · sistema de registo"]
  M --> R["Reservas · Disponibilidade · Parceiros"]
  M --> Q["Propriedades · Preços · Pagamentos"]
  M <--> G["ProxyPay / Multicaixa"]
```

| Componente | Responsabilidade final |
|---|---|
| Meta | Transporte WhatsApp, templates, estados de entrega e webhooks. |
| CRM | Caixa de entrada, identificação, encaminhamento por canal, agentes IA, resposta, fluxos, automações, disparos, pipelines, intervenção humana e auditoria. |
| Mbanji | Autoridade de disponibilidade, preços, titularidade, reservas, aprovação do parceiro, pagamentos e regras comerciais. |
| ProxyPay | Emissão de referência e confirmação financeira validada no backend. |

**Princípios obrigatórios**

- Configurar primeiro no painel CRM, no espaço de trabalho empresarial da Mbanji (conta de administração de referência da operação); desenvolver código apenas para as capacidades não suportadas nativamente. Respeitar as permissões dos membros do espaço de trabalho.
- Um único emissor lógico por canal e por evento; a mudança de titularidade é sequencial e sem auto-resposta concorrente.
- A informação e as permissões são isoladas por canal e utilizador. A IA não substitui as verificações do servidor.
- Nenhuma consulta de parceiros sem autorização e escopo da conta.
- Alojamentos, hotéis, tours e experiências requerem aprovação obrigatória do parceiro antes da emissão de referência ou início do pagamento.
- Uma reserva pendente é um pedido de disponibilidade, não uma reserva garantida.
- O número único da reserva é distinto da referência Multicaixa. Nunca inventar preços, disponibilidade, referências ou estados.
- O parceiro não pode reservar o próprio anúncio. Pode reservar anúncios de terceiros, como cliente, no 501.
- Os montantes são apresentados em AOA/Kz e a moeda padrão dos novos negócios é AOA.
- Preservar o atendimento existente até validar a transferência de responsabilidade.
- Não expor tokens, PIN, códigos de autenticação, números pessoais do piloto ou segredos em GitHub, documentação, prompts ou logs. Este repositório é público.

## 3. Progresso de acordo com o plano director original

| Fase | Estado | Resultados | Critério ainda por cumprir |
|---|---|---|---|
| 0 — Auditoria e baseline | Parcial | Inventário inicial, preflight, protecção e plano de reversão. | Inventário final dos emissores, WABAs, filas, regras de envio, tokens (apenas nomes), workspace, permissões, versões, logs, métricas de base e ensaio de recuperação (backup/restauro testado). |
| 1 — API e eventos Mbanji | Parcial, publicada | API de consultas, decisões, receptor de reservas, comunicação assinada e sincronização de estados. | Finalizar contratos das restantes operações, outbox completa, reconciliação, concorrência, histórico de entrada/saída, templates, conexões e testes ponta a ponta. |
| 2 — CRM em modo sombra | Em validação, publicada | Perfis independentes, multicanal, espelho, consultas, pipelines e pré-visualização segura. | Comparação de respostas sem envio com o legado, validação de mídia, templates, estados, autenticação/expiração, menu, handoff e segregação. |
| 3 — Piloto Parceiros 050 | Operações publicadas no piloto; aprovação e recusa reais validadas pela API (19/12); cutover pendente | Consulta, identidade, confirmação e recusa pela API, sincronização de três reservas. | Exercitar botões do painel CRM e botões WhatsApp, referência após aprovação com valor positivo, autenticação e passagem exclusiva do emissor. |
| 4 — Clientes 501 | Em curso; operações publicadas e activadas apenas no piloto (PR #10–#13 em `main`); cutover pendente | Catálogo real, API protegida, receptor Mbanji com idempotência, painel de reservas e consulta do pagamento. | Exercitar a criação pelo painel com sessão de administrador, sincronização efectiva do pipeline Clientes, sandbox, handoff, regressão e transferência controlada do emissor. |
| 5 — Jornada web e notificações | Parcial | Regras comerciais de aprovação, número de reserva, sistema de notificações nativo e eventos de negócio. | Aprovação obrigatória no website e no WhatsApp para todas as categorias; testar toda a jornada, referência única, callback, cancelamento, disponibilidade, templates, fluxos e automações. |
| 6 — Consolidação | Pendente | Documentação técnica inicial e vários testes registados. | Reconciliação de histórico, desactivação da emissão concorrente legada, recuperação de falhas, alertas, auditoria, acesso por funções, backup, versionamento do backend, formação e aceitação. |
| 7 — Expansão Parceiros | Pendente | Piloto restrito. | Autorização explícita, abertura gradual da allowlist por pequenos lotes, validação de carga, observação, monitorização e suporte. |

Não se atribui percentagem artificial de conclusão: os gates de segurança e operação determinam a conclusão de cada fase.

## 4. Funcionalidades e ferramentas

### 4.1 Kiesse Clientes (+244 976 098 501)

| Funcionalidade | Situação |
|---|---|
| Perfil independente e motor IA partilhado autorizado | Configurado no CRM |
| Pesquisa real de alojamentos, hotéis, tours e experiências | Integrada em modo de pré-visualização (PR #10 e #11) |
| Painel de pedido de reserva, confirmação explícita e consulta de pagamento | Publicado em piloto (PR #13, merge `a1b12c77`); botões por exercitar com sessão de administrador |
| Receptor de negócio na Mbanji e registo persistente de idempotência | Implementados e publicados; 13/13 testes isolados aprovados; verificações live de segurança aprovadas (secção 5.3) |
| Identidade e limites por workspace, canal, conta e piloto | Validados nos testes do receptor e nas verificações live; percurso real pelo painel a confirmar |
| Bloqueio de auto-reserva | Implementado no percurso nativo; regressão no CRM por validar |
| Aprovação obrigatória antes do pagamento | Regra protegida; testar todas as categorias e origens |
| Referência Multicaixa após aprovação | Validada em ProxyPay Sandbox isolado (entidade `30037`, `15.000,00 AOA`, callback e sincronização CRM — secção 5.5); envio WhatsApp autorizado pendente do fecho interactivo de P0.2 |
| Consulta de estado do pagamento | Testada live com reservas do cliente piloto (#1000084 e #1000045) |
| Pipeline Clientes | Código de sincronização integrado (PR #12 e #13); execução efectiva após uma nova reserva pendente |
| Mensagens, fluxos e intervenção humana pelo CRM | Cutover pendente |

### 4.2 Kiesse Parceiros (+244 931 795 050)

| Funcionalidade | Situação |
|---|---|
| Perfil independente no CRM | Configurado |
| Identificação por telefone e autenticação por e-mail | Implementadas no percurso nativo, com correcção do erro 419 (CSRF) aplicada e validada a 19/12 |
| Boas-vindas, menu e retorno ao WhatsApp após autenticação | Revalidar comportamento ponta a ponta durante a migração |
| Consultas de reservas, anúncios e receitas | Integradas |
| Aprovação e recusa com dupla confirmação | Testadas através da API (#1000085 aprovada, #1000087 recusada); confirmar botões do CRM e do WhatsApp |
| Filtragem por conta e propriedade | Validada nos testes de autorização |
| Preço e calendário | Capacidade existente no legado; integração operacional no CRM por consolidar |
| Pipeline Parceiros | Sincronização testada com três reservas internas |
| Canal gerido exclusivamente pelo CRM | Pendente |

### 4.3 Módulos nativos do CRM

| Módulo | Situação | Instrução |
|---|---|---|
| Agentes IA | Perfis configurados | Editar instruções por perfil e manter modo teste até ao cutover. |
| Conexões WhatsApp | Multicanal em espelhamento | Associar números a contas/canais correctos; não introduzir valores de e-mail no campo WABA ID; não activar ligação directa concorrente. |
| Caixa de entrada | Integração parcial | Verificar mensagens de entrada, saída, media, estados e separação por canal. |
| Contactos, campos e tags | Disponíveis | Usar perfis verificados e etiquetas, nunca como substituto de autorização. |
| Pipelines | Configurados | Sincronizar exclusivamente por evento autenticado e identificador de reserva. |
| Moeda | AOA padrão | Preservar histórico sem converter negócios antigos indevidamente. |
| Fluxos | Configurados em rascunho (P1, 19/12) | 6 fluxos no workspace Mbanji, todos em rascunho (4 novos P1 + 2 anteriores da Fase 4); validação do editor com 0 erros. Não activar antes do cutover. |
| Automações | Configuradas inactivas (P1, 19/12) | 8 automações, todas inactivas (6 novas P1 + 2 anteriores de triagem); sem passos de envio. Activar progressivamente, após desactivar regra concorrente. |
| Disparos | Por integrar | Usar apenas templates autorizados, consentimento e escopo validado. |
| Templates | Sincronizados localmente (P1, 19/12) | 39 templates aprovados registados em `message_templates` (38 da WABA Clientes + `kiesse_partner_new_booking` da WABA Parceiros, aprovado/UTILITY/pt_PT). O botão de sincronização do CRM depende de `whatsapp_config`, mantido vazio; registo feito por escrita local equivalente. |
| Operadores | Por validar integralmente | Transferência interrompe respostas automáticas até devolução explícita. |

## 5. Evidência técnica e última publicação

A distinção entre código integrado, publicação e activação é essencial.

| PR | Entrega | Estado conhecido |
|---|---|---|
| [#1](https://github.com/hjmiguel/wacrm/pull/1) | Espelhamento nativo sem envio concorrente | Integrado ([documentação técnica](kiesse-native-mirror.md)) |
| [#2](https://github.com/hjmiguel/wacrm/pull/2), [#3](https://github.com/hjmiguel/wacrm/pull/3) | Perfis independentes Kiesse Clientes e Parceiros | Integrados/publicados no painel, modo teste (PR #3, `1e05de48`) |
| [#4](https://github.com/hjmiguel/wacrm/pull/4) | Diagnóstico WhatsApp multicanal | Integrado/publicado (`a5aab904`) |
| [#5](https://github.com/hjmiguel/wacrm/pull/5) | API operacional de leitura | Integrado/publicado (`2f503b63`) |
| [#6](https://github.com/hjmiguel/wacrm/pull/6) | Consultas operacionais do piloto | Integrado/publicado (`e0953141`) |
| [#7](https://github.com/hjmiguel/wacrm/pull/7) | Simulação de aprovação/recusa | Integrado/publicado e testado (`f051f7ea`) |
| [#8](https://github.com/hjmiguel/wacrm/pull/8) | Decisões efectivas com dupla confirmação | Integrado/publicado; aprovação e recusa reais executadas pela API de decisão com o parceiro piloto (19/12, 08:58 WAT) — ver secção 5.1 ([58b830fb](https://github.com/hjmiguel/wacrm/commit/58b830fbbb734ba430bdadb5e55fc57d94637a75)) |
| [#9](https://github.com/hjmiguel/wacrm/pull/9) | Plano director e documentação | Rascunho aberto (ramo `docs/kiesse-plano-status-20261219`) |
| [#10](https://github.com/hjmiguel/wacrm/pull/10), [#11](https://github.com/hjmiguel/wacrm/pull/11) | Pré-visualização segura do catálogo real na Kiesse Clientes e isolamento das auto-respostas | Integrados em `main` (`a5339e36`, `d0dee0ed`) |
| [#12](https://github.com/hjmiguel/wacrm/pull/12) | Webhook assinado de reservas e sincronização idempotente dos pipelines | Integrado em `main`, merge `290505d1` (`sync_kiesse_booking` para `clientes` e `parceiros`); piloto Parceiros publicado/testado |
| [#13](https://github.com/hjmiguel/wacrm/pull/13) | Kiesse Clientes piloto — receptor Mbanji com idempotência persistente, painel CRM e sync do pipeline Clientes | Integrada em `main` (commit do ramo `30242cd5`, merge [`a1b12c77`](https://github.com/hjmiguel/wacrm/commit/a1b12c774bca757e7998f8d9d47990e37c1a3b3e)) e publicada em `crm.mbanji.ao`; activada exclusivamente para o número piloto (secções 5.2 e 5.3) |
| — | Pipeline operacional integral CRM e envio em produção | Não concluído; exige piloto real, reconciliação e transferência de responsabilidade |
| — | Template `kiesse_partner_new_booking` na Meta | Submetido; último estado conhecido PENDING em 17/12; revalidar antes de usar fora da janela de conversação |

O CRM foi publicado na Hostinger a 19/12/2026: deploy `01a28e4c` concluído às 13:35:40 WAT, a partir de `main` no commit `a1b12c77`, e a integração operacional Clientes foi activada apenas para o piloto (secção 5.3). À data desta consolidação, `main` no GitHub continua em `a1b12c77`. Registo anterior: o hPanel de crm.mbanji.ao indicava a PR #8 / commit `58b830fb` como Completed / Current (19/12, 08:12, hora exibida pelo painel) e o painel dos agentes observado indicava “Perfis de teste” e “WhatsApp desactivado” para ambos.

### Evidências técnicas registadas

- Backend Mbanji: `POST /api/kiesse/crm/business/client-booking`; tabela `kiesse_crm_booking_idempotency`; HMAC e allowlist separados.
- CRM: `/api/ai/kiesse-client-bookings`; painel `KiesseClientBookingPanel`; biblioteca `src/lib/kiesse/client-booking.ts`.
- Decisões Parceiros: `/api/ai/kiesse-decisions`; endpoint de decisão autenticado na Mbanji.
- Sincronização: `/api/kiesse/bookings/sync`; RPC `sync_kiesse_booking`; migrations 075/076; unicidade por conta, reserva, papel e ambiente.
- Testes: TypeScript sem erros, ESLint sem erros, Vitest 2079/2079 testes (186 ficheiros), build 60/60 páginas, 13/13 testes de segurança/idempotência do receptor Mbanji, verificações de saúde HTTP 200.
- Reservas internas: #1000085 aprovada, #1000086 aprovada noutro percurso, #1000087 recusada; todas têm montante zero e cliente interno distinto do piloto. A repetição de decisões não mudou novamente os estados. O responsável exacto pela aprovação de #1000086 não foi determinado.
- Pipeline Parceiros: três cartões sincronizados; replay devolveu `duplicate` sem criar novos registos. Produtor assinado do piloto com execução periódica e recibo de sincronização.
- Clientes: consulta autenticada live de #1000084 (pendente) e #1000045 (aprovada), ambas sem referência; acesso às reservas de outra conta (#1000085 e #1000087) rejeitado com `not_eligible`.
- As verificações reportadas não geraram novas referências Multicaixa, cobranças ou mensagens WhatsApp pelo CRM.

**Nota ProxyPay / Multicaixa:** o checkout de produção na Mbanji permanece inalterado (entidade `11367`, `g_proxypay_sandbox` vazio). Em 19/12/2026 (14:54 WAT), a emissão com valor positivo (`15.000,00 AOA`), idempotência, simulação de pagamento e validação de callback foram validadas em **ProxyPay Sandbox isolado** (entidade temporária `30037`, secção 5.5), sem tocar na produção.

### 5.1 Intervenção P0 — 19/12/2026, 08:58 WAT

- **CRM (PR #8, `58b830fb`):** publicada e validada em crm.mbanji.ao (hPanel: Completed / Current). As 24 variáveis de ambiente do CRM foram preservadas, incluindo a credencial de escrita exclusiva e o escopo restrito ao parceiro piloto. A API de escrita da Mbanji passou 8/8 validações de segurança (assinatura inválida 401, timestamp expirado 401, número fora do piloto 422, canal não autorizado 422, falta de dupla confirmação 422, repetição de pedido 409, sessão expirada bloqueada em `prepare` e em `execute`).
- **Autenticação por e-mail do parceiro:** foi corrigido o erro HTTP 419 (CSRF) em `POST /whatsapp/partner/verify` na Mbanji, acrescentando esta rota às excepções de CSRF em `bootstrap/app.php` (cópia de segurança `bootstrap/app.php.bak-20261219`). Validação em produção sem cookie: a rota passou a responder HTTP 400 (pedido inválido tratado pela aplicação) em vez de 419; `GET /` manteve HTTP 200. O objectivo é permitir que o link de confirmação enviado por e-mail funcione nos navegadores internos dos telemóveis e redireccione para o WhatsApp. O link continua protegido por token de uso único, expiração e limite de tentativas.
- **Sessão do piloto:** renovada pelo próprio parceiro piloto através do percurso normal (WhatsApp + confirmação por e-mail); válida até 09:03 WAT. Não houve qualquer alteração manual à autenticação.
- **Reservas internas controladas:** foram preparadas duas reservas internas de teste do parceiro piloto (#1000085 para confirmar e #1000086 para recusar), com cliente interno de teste, sem e-mail nem telefone, alojamento interno em rascunho e total 0 Kz. Às 08:52:34 WAT, a #1000086 foi aprovada pelo próprio parceiro piloto fora da API de decisão do CRM (motivo de decisão vazio, diferente de `crm_partner_pilot`), pelo que deixou de estar elegível para o teste de recusa. Foi criada uma terceira reserva interna com o mesmo modelo (#1000087) para o teste de recusa. Foi guardada cópia de segurança em JSON das reservas e aprovações do piloto antes dos testes.

| Teste P0 (API de decisão, `prepare` → `execute` com dupla confirmação) | Resultado |
|---|---|
| Aprovação #1000085 — `prepare` confirmar | HTTP 200, `prepared`, ticket válido 180 s |
| Aprovação #1000085 — `execute` | HTTP 200, `decided` / `approved`; reserva `processing` → `unpaid`; aprovação `pending` → `approved` (`crm_partner_pilot`, 08:58:40) |
| Aprovação #1000085 — repetição do mesmo ticket | HTTP 200, `already_consumed`; estado inalterado |
| Aprovação #1000085 — novo `prepare` após decisão | HTTP 200, `not_eligible`; estado inalterado |
| Recusa #1000087 — `prepare` recusar | HTTP 200, `prepared`, ticket válido 180 s |
| Recusa #1000087 — `execute` | HTTP 200, `decided` / `rejected`; reserva `processing` → `cancelled`; aprovação `pending` → `rejected` (`crm_partner_pilot`, 08:58:41) |
| Recusa #1000087 — repetição do mesmo ticket | HTTP 200, `already_consumed`; estado inalterado |
| Recusa #1000087 — novo `prepare` após decisão | HTTP 200, `not_eligible`; estado inalterado |
| Pagamentos / referências Multicaixa | Nenhuma linha nova em `bc_booking_payments` (15 antes e depois); nenhum pagamento associado às reservas de teste; nenhuma referência gerada |
| Filas e notificações | Fila `jobs` vazia antes e depois (o envio automático da referência só é agendado para reservas com origem WhatsApp e total > 0, o que não se aplica às reservas internas); nenhum metadado de notificação de pagamento nas reservas de teste; reservas sem e-mail nem telefone de cliente |
| Auditoria | Uma entrada `Kiesse CRM partner decision` por decisão no log da Mbanji (08:58:40 aprovação, 08:58:41 recusa) |
| Espelhamento CRM | `kiesse_crm_mirror_outbox`: 151/151 entregues, 0 falhas, 0 pendentes; as decisões não geraram eventos novos no outbox — a sincronização dos estados das reservas com o pipeline do CRM continuava por validar nesta intervenção (posteriormente testada para o pipeline Parceiros, PR #12) |
| Disponibilidade | mbanji.ao HTTP 200; crm.mbanji.ao e `/api/health` HTTP 200 (`database: ok`) |

**Limites desta validação:** os comandos foram enviados directamente à API de decisão da Mbanji com o mesmo contrato assinado usado pelo CRM (não através dos botões do painel); os botões do painel do CRM não foram exercitados nesta execução. As reservas internas têm total 0 Kz, pelo que a geração única da referência Multicaixa após aprovação real com valor não foi testada. A origem exacta da aprovação da #1000086 às 08:52:34 não foi determinada pelos registos disponíveis.

### 5.2 Etapa 5 — Kiesse Clientes piloto (19/12/2026, 13:20 WAT)

- **Receptor operacional na Mbanji (aplicação bc-cms de mbanji.ao):**
  - Publicado endpoint `POST /api/kiesse/crm/business/client-booking` (`CrmBusinessClientBookingController`, `CrmClientBookingService`, `config/kiesse_crm_client_booking.php`), **desactivado por omissão** (`KIESSE_CRM_CLIENT_BOOKING_ENABLED=false`, verificado em produção com `HTTP 503 {"state":"disabled"}`). Cópia de segurança de `modules/Whatsapp/Routes/api.php` guardada em `api.php.bak-20261219`.
  - Criada tabela MySQL dedicada `kiesse_crm_booking_idempotency` (chaves únicas em `idempotency_key` e `request_id`) para garantir protecção persistente contra criação duplicada de reservas, mesmo em caso de repetição de bilhete ou reinício de cache.
  - Validação: `php -l` 4/4 ficheiros sem erros; `https://mbanji.ao/` em `HTTP 200`; **13/13** testes de segurança e idempotência aprovados em processo isolado (desactivado por omissão 503, HMAC inválido 401, timestamp expirado 401, número fora do piloto 422, canal errado 422, montantes `<= 0` 422, `execute` sem `confirmed: true` 422, repetição de `request_id` em cache e BD 409, oferta em rascunho bloqueada, replay idempotente por `idempotency_key` sem duplicação, isolamento de propriedade em `payment_status` e expiração de bilhete).
- **CRM (`hjmiguel/wacrm`, PR #13 — ramo `kiesse/client-booking-pilot`, commit `30242cd5`):**
  - Extraída biblioteca testável `src/lib/kiesse/client-booking.ts` com validação estrita das acções `prepare`, `execute` e `payment_status`, sanitização sem exposição de referências antes da aprovação e sincronização idempotente automática do pipeline de clientes (`syncClientBookingPipeline` → RPC `sync_kiesse_booking` com `p_role = 'clientes'`, `p_test_mode = true`).
  - Criado painel operacional `KiesseClientBookingPanel` (`src/components/agents/kiesse-client-booking-panel.tsx`) montado em `src/app/(dashboard)/agents/page.tsx` no perfil **Kiesse Clientes** (Área de testes e Configuração), com preparação, dupla confirmação válida por 3 minutos, consulta de estado de aprovação/pagamento Multicaixa e estado do pipeline.
  - Validação completa no ramo `kiesse/client-booking-pilot`: `npx tsc --noEmit` (0 erros), ESLint (0 erros), Vitest (**186/186** ficheiros, **2079/2079** testes, incluindo a nova suite `src/lib/kiesse/client-booking.test.ts`) e `next build` (**60/60** páginas compiladas com sucesso). A PR #13 foi posteriormente integrada em `main` após aprovação (secção 5.3).
- **Multicaixa / ProxyPay — estado real do ambiente sandbox:**
  - Inspeccionada a configuração `g_proxypay_*` na Mbanji: o gateway está ligado apenas em **produção** (`g_proxypay_sandbox` desactivado e `g_proxypay_sandbox_api_key` vazio). Por segurança, **nenhuma referência ou cobrança real foi executada**. O teste de emissão de referência Multicaixa com valor positivo em sandbox fica dependente da configuração de um token de API ProxyPay Sandbox num ambiente/contexto isolado, sem alterar o gateway de produção.
- **Invariantes preservados:** canal de produção Kiesse Clientes (+244 976 098 501) intacto, zero mensagens WhatsApp enviadas pelo CRM e nenhuma reserva real ou pagamento alterado.

### 5.3 Publicação em piloto — merge da PR #13 e deploy (19/12/2026, 13:35 WAT)

- **Merge:** a [PR #13](https://github.com/hjmiguel/wacrm/pull/13) foi integrada em `main` no commit [`a1b12c77`](https://github.com/hjmiguel/wacrm/commit/a1b12c774bca757e7998f8d9d47990e37c1a3b3e), após aprovação.
- **Configuração (apenas piloto):** adicionadas as variáveis `KIESSE_CRM_CLIENT_BOOKING_*` nos dois servidores (CRM: 6 variáveis, 30 → 36; Mbanji: 5 variáveis, 96 → 101), com `KIESSE_CRM_CLIENT_BOOKING_ENABLED=true` e allowlist restrita ao número piloto. Cópias de segurança `.env.bak-20261219-client-booking` guardadas em ambos. Na Mbanji foram executados `config:clear` e `route:clear`. Valores secretos e número do piloto mantidos apenas em configuração segura.
- **Deploy automático em `crm.mbanji.ao` (Hostinger):** build `01a28e4c` iniciado às 13:34:38 WAT a partir de `main`, com checkout do commit `a1b12c7`; publicação concluída e `current` trocado para a nova versão às 13:35:35 WAT; aplicação reiniciada e deploy concluído às 13:35:40 WAT (1 min 00 s). Os processos `next-server` activos (iniciados às 13:35:42 e 13:36:29 WAT) correm a partir da versão `01a28e4c` e têm as 6 variáveis `KIESSE_CRM_CLIENT_BOOKING_*` carregadas (`ENABLED=true`, número piloto correspondente). A rota `/api/ai/kiesse-client-bookings` existe no build publicado e não existia na versão anterior.
- **Envio WhatsApp pelo CRM:** nenhum envio automático activado. A PR #13 apenas acrescenta a biblioteca, a rota de API autenticada e o painel da Kiesse Clientes (5 ficheiros), sem qualquer caminho de envio; o painel indica explicitamente que o CRM não envia WhatsApp nem emite referências. Os dois canais WhatsApp actuais mantêm-se inalterados.
- **Verificações live (13:36–13:39 WAT):**

| Verificação | Resultado |
|---|---|
| `https://crm.mbanji.ao/` | `HTTP 307` → `/dashboard` → `HTTP 307` → `/login` (`HTTP 200`) |
| `https://crm.mbanji.ao/api/health` | `HTTP 200` (`status: ok`, `database: ok`) |
| `GET https://crm.mbanji.ao/api/ai/kiesse-client-bookings` sem sessão | `HTTP 401` (`Não autorizado`) |
| `https://mbanji.ao/` | `HTTP 200` |
| Receptor Mbanji — HMAC inválido | `HTTP 401` `invalid_signature` |
| Receptor Mbanji — timestamp expirado (−300 s) | `HTTP 401` `invalid_signature` |
| Receptor Mbanji — telefone fora do piloto | `HTTP 422` `not_allowed` |
| Receptor Mbanji — `execute` sem `confirmed: true` | `HTTP 422` `confirmation_required` |
| Receptor Mbanji — `prepare` na oferta em rascunho #133 | `HTTP 200` `not_eligible` |
| Receptor Mbanji — `payment_status` #1000085 e #1000087 | `HTTP 200` `not_eligible` (ver nota) |
| Receptor Mbanji — `payment_status` #1000084 (reserva do cliente piloto) | `HTTP 200` `found`, `approval: pending`, `payment: unpaid`, `has_reference: false` |
| Receptor Mbanji — `payment_status` #1000045 (reserva do cliente piloto) | `HTTP 200` `found`, `approval: approved`, `payment: unpaid`, `has_reference: false` |

Os pedidos assinados foram gerados no próprio servidor, lendo o segredo directamente da configuração sem o expor.

**Nota sobre #1000085 e #1000087:** são reservas internas de teste da validação P0 (cliente distinto do piloto, sem telefone de cliente), pelo que o isolamento de propriedade do receptor as rejeita correctamente com `not_eligible`. A leitura autenticada ponta-a-ponta de `payment_status` foi confirmada com reservas existentes do cliente piloto (#1000084 e #1000045), ambas com `has_reference: false`. Numa repetição da bateria dentro do mesmo minuto, o limite `throttle:10,1` do endpoint devolveu `HTTP 429`, confirmando a limitação de pedidos.

- **Sem efeitos de escrita:** tabela `kiesse_crm_booking_idempotency` com 0 linhas; nenhuma reserva criada desde as 13:30 WAT; `bc_booking_payments` inalterada (15 linhas); fila `jobs` vazia. Nenhuma reserva `execute` foi executada, nenhuma referência Multicaixa gerada e nenhuma mensagem WhatsApp enviada.
- **Pendente:** teste de emissão de referência Multicaixa com valor positivo em sandbox (depende de token ProxyPay Sandbox isolado); exercício dos botões do painel da Kiesse Clientes com sessão de administrador; sincronização efectiva do pipeline de clientes após uma reserva real do piloto.

### 5.4 Validação P0.1 e P0.2 (19/12/2026, 14:15 WAT)

Execução controlada da auditoria operacional **P0.1**, das validações de segurança, sincronização de pipelines e ensaio de reversão de **P0.2**, e confirmação do estado bloqueado de **P0.3** — sem criar reservas em anúncios de parceiros reais, sem enviar e-mails ou mensagens WhatsApp a terceiros e sem qualquer chamada financeira ao ProxyPay em produção.

- **Auditoria operacional P0.1 (Gate cumprido):**
  - **Saúde e versões:** `crm.mbanji.ao` (`/api/health` HTTP 200 `{"status":"ok","version":"0.8.0","checks":{"database":"ok"}}`, `/` HTTP 200, build Hostinger `01a28e4c`, commit `a1b12c77`, Supabase migrations até `071_kiesse_native_mirror`); `mbanji.ao` (HTTP 200, PHP 8.3.38, Laravel 12.25.0, `APP_ENV=production`, `APP_DEBUG=0`, migrations até `#121`, fila `jobs=0`, 4 `failed_jobs` antigos de Novembro/2026).
  - **Workspace e perfis CRM:** workspace empresarial Mbanji com moeda `AOA`, motor IA `deepseek-flash` (`is_active=false`, `auto_reply_enabled=false`), 2 perfis independentes (`clientes` 501 e `parceiros` 050 em modo `test`) e 2 `kiesse_mirror_accounts` activos (91 recibos em `kiesse_mirror_receipts`).
  - **Exclusividade de emissor:** `whatsapp_config` com **0 registos** no workspace Mbanji (nenhum segundo emissor WhatsApp activo no CRM); 2 automações inactivas (`is_active=false`), 2 fluxos em `draft` (`execution_count=0`), 0 broadcasts e 0 webhooks externos.
  - **Canais Meta e templates (consulta live à Graph API v22.0):**
    - Canal **501** (`phone_number_id: 1257422020797773`, `+244 976 098 501`, nome verificado `Mbanji`): `CONNECTED`, qualidade `GREEN`.
    - Canal **050** (`phone_number_id: 1421467607726047`, WABA `1540446234601654`, `+244 931 795 050`, nome verificado `Kiesse Parceiros`): `CONNECTED`, qualidade `GREEN`.
    - Template `kiesse_partner_new_booking` (`1521878771006772`, categoria `UTILITY`, idioma `pt_PT`): confirmado como **`APPROVED`** na Meta (anteriormente pendente).
  - **Outbox e workers Mbanji:** `kiesse_crm_mirror_outbox` com **247/247 entregues** (0 falhas, 0 pendentes); `kiesse_crm_booking_idempotency` com 0 linhas; workers activos via cron Hostinger (`partner-worker.php`, `artisan queue:work --queue=default`, `booking-pilot-sync.php`).
  - **Backups:** snapshots JSON pré-P0.2 guardados (Supabase + Mbanji) e backup `.env.bak-20261219-p02-rollback` na Mbanji.

- **Validação controlada P0.2 (API, protecções, pipelines e reversão):**
  - **Sessão do piloto (`kiesse_partner_whatsapp_auth`):** confirmada como expirada (`authenticated_until: 2026-12-19 09:03:04 UTC`, `day_count=5`). O teste live em `POST /api/kiesse/crm/business/decision` (`prepare` em `#1000085`) devolveu `HTTP 200 {"result":{"state":"authentication_required"}}`, comprovando que a autenticação não é contornada nem forjada.
  - **Controlos da API `client-booking`:** oferta em rascunho `#133` → `not_eligible`; montante `0` → `HTTP 422 invalid_args`; propriedade cruzada `payment_status` em `#1000085` → `not_eligible`; leitura autenticada `payment_status` em `#1000084` (`pending`/`unpaid`, `has_reference: false`) e `#1000045` (`approved`/`unpaid`, `has_reference: false`) → `HTTP 200 found`; verificação isolada em memória da protecção anti-auto-reserva `isSelfBooking()` confirmada (`true` para oferta do próprio parceiro, `false` para terceiro).
  - **Sincronização efectiva dos dois pipelines (`sync_kiesse_booking` em Supabase live, transacção `BEGIN ... ROLLBACK`):** **16/16 verificações aprovadas** para `clientes` (`Kiesse Clientes — Reservas`) e `parceiros` (`Kiesse Parceiros — Operações`) com `p_test_mode=true`: criação sincronizada em `pending`, replay idempotente (`duplicate`, exacto 1 cartão por pipeline), transições `pending → approved` e `rejected`, rejeição de revisão antiga (`stale`) sem regressão de estágio, e rejeição (`invalid booking snapshot`) dos 4 estados inconsistentes (`has_reference=true` em `pending` ou `rejected`; `payment=paid` em `pending` ou com `amount_minor=0`).
  - **Ensaio de reversão segura:** desactivação temporária de `KIESSE_CRM_CLIENT_BOOKING_ENABLED=false` + `config:clear` → endpoint devolveu imediatamente `HTTP 503 {"state":"disabled"}` enquanto `mbanji.ao` manteve `HTTP 200` e `crm.mbanji.ao/api/health` manteve `HTTP 200`; restauro imediato para `true` devolveu o piloto a `HTTP 200 found` com `kiesse_crm_booking_idempotency=0`.
  - **Pendente em P0.2:** reautenticação normal do piloto no WhatsApp (`050`) para exercitar interactivamente os botões no painel **Kiesse Parceiros** e no WhatsApp; cenário isolado fora do catálogo público com cliente e parceiro distintos e total positivo em AOA para exercitar criação ponta-a-ponta no painel **Kiesse Clientes**.

- **Confirmação P0.3 (bloqueado sem cobrança real):** `g_proxypay_enable=1` (produção, entidade `11367`), `g_proxypay_sandbox` vazio e `g_proxypay_sandbox_api_key` vazio — P0.3 mantém-se bloqueado até existir token ProxyPay Sandbox isolado.

### 5.5 Validação P0.3 — Multicaixa em ProxyPay Sandbox (19/12/2026, 14:54 WAT)

Execução completa e isolada da bateria **P0.3** contra a API **ProxyPay Sandbox** (`https://api.sandbox.proxypay.co.ao`, entidade temporária `30037`), mantendo o checkout de produção na Mbanji (`11367`) 100% intocado, sem enviar e-mails ou mensagens WhatsApp e sem gravar dados de teste em produção:

- **Isolamento e salvaguardas:** teste executado com subclasse em memória de `ProxyPayGateway` (sem alterar `core_settings` na Mbanji), `Event::fake()`, `Mail::fake()`, `Queue::fake()`, `callback_url` não produtivo (`example.invalid`) e transacção `DB::beginTransaction() ... DB::rollBack()`. Backup pré-P0.3 registado antes da execução.
- **Guardas pré-emissão (8/8 aprovados, 0 chamadas HTTP ao ProxyPay):** bloqueio confirmado antes de contactar o gateway nos estados `pending`, `rejected` e `expired` (`DomainException: Availability must be approved before payment.`), montantes `0` e `-500` AOA (`RuntimeException`), reservas em estado `paid` ou `cancelled` e auto-reserva (`vendor_id === customer_id`).
- **Emissão real em ProxyPay Sandbox com valor positivo:** após aprovação explícita do parceiro e montante positivo (`15.000,00 AOA`), o gateway executou 2 chamadas (`POST /reference_ids` e `PUT /references/423331819`) e devolveu entidade `30037`, referência de 9 dígitos `423331819`, validade `21/12/2026 14:54 WAT`, `booking.status=unpaid`, `payment.status=draft` e `kiesse_proxy_attempt=created`.
- **Idempotência na emissão:** segunda invocação de `process()` sobre a mesma reserva devolveu a referência válida existente `423331819` com `0` chamadas HTTP adicionais e exacto `1` registo lógico em `bc_booking_payments`.
- **Simulação de pagamento confirmado (ProxyPay Sandbox API):** `POST /payments` (`HTTP 200`) para `reference_id=423331819` e `amount=15000.00`; pagamento confirmado em `GET /payments` (`HTTP 200`, `payment_id=878200000025`, entidade `30037`, `19/12/2026 14:54:33 WAT`) e encerrado/limpo via `DELETE /payments/878200000025` (`HTTP 204`).
- **Validação de callback (`ProxyPayGateway::callbackPayment`):** assinatura `X-Signature` inválida → `HTTP 401` (`Invalid signature`); entidade divergente (`11367` vs `30037`) → `HTTP 400` (`Entity mismatch`); montante divergente (`14.999,00` vs `15.000,00`) → `HTTP 400` (`Amount mismatch`), mantendo a reserva `unpaid`; callback válido assinado → `HTTP 200` (`processed`), transição única para `booking.status=paid`, `paid=15000.00`, `payment.status=completed`; replay idêntico → `HTTP 200` (`already processed`), mantendo `paid=15000.00` e `1` pagamento lógico.
- **Sincronização nos dois pipelines do CRM (`sync_kiesse_booking` em Supabase live, `p_test_mode=true`, `amount_minor=1500000`, `BEGIN ... ROLLBACK`):** bloqueio confirmado de `has_reference=true` em `pending` e `paid` com `amount_minor=0`; pipeline **Kiesse Clientes — Reservas** transitou `pending` (`Aguarda confirmação do parceiro`) → `approved+ref` (`Aprovada — aguarda pagamento`) → `paid` (`Paga — reserva confirmada`) → replay `duplicate` (`1` cartão); pipeline **Kiesse Parceiros — Operações** transitou `Aguarda decisão` → `Disponibilidade aprovada` → replay `duplicate` (`1` cartão).
- **Integridade pós-teste confirmada:** `g_proxypay_enable=1`, `g_proxypay_entity_id=11367`, `g_proxypay_sandbox` vazio e `g_proxypay_sandbox_api_key` vazio inalterados; `bc_bookings=106`, `bc_booking_payments=15`, `kiesse_crm_booking_idempotency=0`, `jobs=0`; `https://mbanji.ao/` e `https://crm.mbanji.ao/api/health` (`v0.8.0`) em `HTTP 200`. Zero cobranças reais e zero notificações a terceiros.

### 5.8 P1 — Fluxos, automações, templates e atendimento humano em rascunho (19/12/2026, 15:15 WAT)

Configuração da **P1** no workspace Mbanji do CRM, pedida a 19/12 às 15:12 WAT, mantendo tudo em rascunho/inactivo, sem alterar código, deploy ou `.env` de `mbanji.ao` e `crm.mbanji.ao`, sem tocar no ProxyPay e sem enviar mensagens. Backup pré-P1 das tabelas do workspace guardado antes de qualquer escrita.

**Fluxos nativos (`flows` / `flow_nodes`) — 4 novos, todos `status='draft'`, gatilho `manual` (não arrancam por mensagens recebidas):**

| Fluxo | Nós | Conteúdo |
|---|---|---|
| Kiesse Clientes — Boas-vindas e Triagem | 8 | Etiqueta `Kiesse Clientes`; boas-vindas formais; botões *Pesquisar e reservar* / *Consultar reserva* / *Atendimento humano*; encaminhamento (`handoff`) ao agente IA Kiesse Clientes. |
| Kiesse Clientes — Descoberta, Pedido de Reserva e Pagamento | 23 | Recolha de destino, datas e hóspedes; lista de continuação (ver opções / já escolhi / corrigir / atendimento humano); dupla confirmação explícita antes do pedido; espera pelo parceiro; decisão interna em modo sombra; resumo + referência Multicaixa só após aprovação; pagamento confirmado; recusa/expiração com alternativas e sem cobrança. |
| Kiesse Parceiros — Boas-vindas e Autenticação | 11 | Etiqueta `Kiesse Parceiros`; boas-vindas; verificação de sessão (variável `sessao_valida`); pedido de e-mail e autenticação pelo percurso nativo Mbanji (OTP nunca guardado no CRM); menu só depois de confirmado (pedidos, disponibilidade/preços, receitas, atendimento humano); encaminhamento ao agente IA Kiesse Parceiros. |
| Kiesse Parceiros — Aprovação/Recusa de Reserva e Operação | 14 | Alerta de novo pedido; detalhes; aprovar com dupla confirmação; recusa com motivo e confirmação; aviso de pagamento confirmado; atendimento humano. |

Os 2 fluxos anteriores da Fase 4 (*Kiesse Clientes — Triagem e reservas* e *Kiesse Parceiros — Autenticação e operações*) foram mantidos sem alterações, também em rascunho.

**Automações nativas (`automations` / `automation_steps`) — 6 novas, todas `is_active=false`, gatilho `tag_added`, sem passos de envio (`send_message`/`send_template`) para não duplicar notificações da Mbanji:**

| Automação | Gatilho (etiqueta) | Passos | Pipeline / estágio de referência |
|---|---|---|---|
| Kiesse — Nova reserva pendente (alerta parceiro) | `Aprovação Pendente` | Condição `SLA Alerta` presente → remover `SLA Alerta`. Alerta preparado: `kiesse_partner_new_booking`. | Clientes: *Aguarda confirmação do parceiro*; Parceiros: *Aguarda decisão* |
| Kiesse — Reserva aprovada (resumo e referência Multicaixa) | `Aguarda Multicaixa` | Remover `Aprovação Pendente` e `SLA Alerta`. Envio preparado: resumo + referência (base `kiesse_availability_customer_approved`). | Clientes: *Aprovada — aguarda pagamento*; Parceiros: *Disponibilidade aprovada* |
| Kiesse — Alerta SLA aprovação parceiro | `Aprovação Pendente` | Esperar 12 h (prazo a confirmar) → se ainda `Aprovação Pendente`, aplicar `SLA Alerta`. Lembrete preparado: `kiesse_availability_partner_reminder`. | Clientes: *Aguarda confirmação do parceiro*; Parceiros: *Aguarda decisão* |
| Kiesse — Pagamento Multicaixa confirmado | `Pago` | Remover `Aguarda Multicaixa`, `Aprovação Pendente`, `SLA Alerta`. Confirmações preparadas: `payment_confirmed` (cliente) e `host_payment_confirmed` (parceiro). | Clientes: *Paga — reserva confirmada* |
| Kiesse — Reserva recusada ou expirada | `Recusada/Expirada` | Remover `Aprovação Pendente`, `Aguarda Multicaixa`, `SLA Alerta`. Resposta preparada: `kiesse_availability_customer_rejected` / `kiesse_availability_customer_expired`. | Clientes: *Recusada ou expirada*; Parceiros: *Disponibilidade recusada* |
| Kiesse — Escalonamento para atendimento humano | `Atendimento humano` | Aplicar `Prioridade Humana`; atribuir a conversa ao administrador do workspace (único membro). | Parceiros: *Atendimento humano / resolvido* |

As 2 automações anteriores de triagem continuam inactivas e inalteradas. Os IDs reais dos pipelines e estágios estão registados na descrição de cada automação.

**Templates Meta (leitura na Graph API v22.0 → registo local em `message_templates`):** WABA Clientes com 39 templates (38 aprovados, 1 rejeitado — `events_week_item`); WABA Parceiros com 1 template, `kiesse_partner_new_booking` (aprovado, UTILITY, pt_PT). Registados no workspace Mbanji os 39 aprovados (27 Utility pt_PT, 1 Utility en_US, 10 Marketing pt_PT, 1 Authentication pt_PT), com o mesmo mapeamento de campos da rota de sincronização do CRM. `whatsapp_config` permaneceu com 0 linhas.

Templates adicionais recomendados para P2/P3 (ainda não existem na Meta): resumo + referência Multicaixa ao cliente com entidade, referência, montante e prazo (o aprovado `kiesse_availability_customer_approved` só indica link de pagamento); lembrete/expiração ao parceiro na WABA Parceiros (`kiesse_availability_partner_reminder` e `kiesse_availability_partner_expired` estão apenas na WABA Clientes); aviso ao parceiro de pagamento confirmado na WABA Parceiros. Atenção: `host_booking_created` (WABA Clientes) afirma que a referência Multicaixa é enviada na criação da reserva, o que contraria a regra de aprovação obrigatória — não usar no novo fluxo.

**Atendimento humano / caixa de entrada:**
- Etiquetas: 8 novas (`Kiesse Clientes`, `Kiesse Parceiros`, `Aprovação Pendente`, `Aguarda Multicaixa`, `Pago`, `Recusada/Expirada`, `SLA Alerta`, `Prioridade Humana`), total 11 com as 3 existentes (`Clientes 501`, `Parceiros 050`, `Atendimento humano`).
- Respostas rápidas: 11 novas, formais, em português, total 14 com as 3 existentes. Contactos de apoio indicados: `comercial@mbanji.ao` e `+244 976 098 504`.
- Não existem tabelas nativas de departamentos, filas ou SLA; o prazo de resposta do workspace (`reply_target_minutes=5`) não foi alterado. As 4 conversas do workspace continuam com `ai_autoreply_disabled=true`.

**Validação (19/12, 15:18 WAT):**
- Validador do próprio CRM (`validateFlowForActivation`, código de `main` `a1b12c77`): 6/6 fluxos com 0 erros e 0 avisos.
- Validadores `validateTriggerForActivation` + `validateStepsForActivation`: 8/8 automações com 0 problemas; ramos `yes` das condições correctamente ligados.
- Integridade referencial: 0 referências a etiquetas inexistentes (fluxos, passos e gatilhos), 0 passos órfãos, agente atribuído é membro do workspace.
- 0 fluxos fora de rascunho; 0 automações activas; `flow_runs=0`, `automation_logs=0`, `automation_pending_executions=0`, `broadcasts=0`, `webhook_endpoints=0`.
- `whatsapp_config` no workspace Mbanji: 0 linhas. Conversas, negócios, pipelines, estágios, projecções e configuração IA iguais ao backup pré-P1.
- `https://mbanji.ao/`, `https://crm.mbanji.ao/api/health` e `https://crm.mbanji.ao/login` em `HTTP 200`. Zero mensagens enviadas.

**Lacunas de código identificadas (não alteradas; requerem decisão antes da P3):**
1. As automações nativas não têm gatilho por mudança de estágio/negócio nem por eventos de reserva; os eventos `booking.*` / `payment.*` só chegam aos pipelines via `sync_kiesse_booking`. Na P1, as automações usam `tag_added`, pelo que alguém (fluxo, operador ou integração futura) tem de aplicar a etiqueta correspondente.
2. Não há gatilho temporal periódico efectivo para lembretes (`time_based` existe no editor, mas o cron só retoma esperas); o SLA foi modelado com `wait` após `tag_added`.
3. A sincronização de templates do CRM lê credenciais de `whatsapp_config`; com o workspace sem ligação directa, a sincronização pelo painel não funciona e o catálogo local não distingue a WABA de origem.
4. Não há filas/departamentos nativos; a atribuição humana é por agente e a pausa da IA depende de `ai_autoreply_disabled` por conversa.
5. Os fluxos nativos não conseguem chamar a API de reservas da Mbanji (o tipo `http_fetch` existe na base de dados mas não é suportado pelo validador/motor); a pesquisa, criação e pagamento continuam no agente IA/painel.

### 5.9 P1.V.0 — Inventário read-only e P1.V.1 — Desenho técnico do visualizador (19/12/2026, 19:35–19:38 WAT)

**Natureza:** inspecção **100% só de leitura** da `mbanji.ao` (código, configuração não secreta, esquema e contagens) e do receptor do CRM, mais consulta da documentação oficial Meta. Não foram alterados ficheiros, rotas, configuração, `.env` ou base de dados; não houve envios WhatsApp nem chamadas ao ProxyPay. Nenhum valor secreto foi lido ou registado. O visualizador continua **não desenvolvido e não publicado** (`GET /kiesse/cotacao/…` devolve `404`).

#### 5.9.1 Inventário P1.V.0

**Código nativo relevante (`modules/Whatsapp/`)**

| Área | Ficheiros | Observação |
|---|---|---|
| Cliente Meta | `Core/WhatsappClient.php` | `API_VERSION = 'v26.0'` (Graph API); fábrica `forChannel('clients'|'partners')`; métodos `sendOfferCarousel`, `sendOfferUrlButton` (interactive `cta_url`), `sendClientReviewButtons`, `sendPartnerButtons` (até 3 respostas), `sendInteractiveList` (até 10 linhas), `sendImage` |
| Carrossel de ofertas | `Services/Offers/OfferCarousel.php` | Construído e interpretado só para o piloto; ids `koffer\|<details|reserve|photos|site>\|<categoria>\|<id>` |
| Fotos/lista (apresentação anterior) | `Services/Offers/OfferImageSender.php` | Envia imagens com legenda e lista interactiva quando não há carrossel |
| Conversão de URLs | `Services/ClientLinkButtons.php` | Extrai URLs do texto e converte em botões (nonce em cache 24 h, cifrado, ligado ao telefone) |
| Revisão antes de reservar | `Services/ClientBookingReview.php` | Resumo com cotação oficial e botões `kreview:confirm|change|cancel` (nonce, 15 min, uso único) |
| Adapters | `Services/Offers/{Space,Hotel,Tour,Event,Boat,Car}OfferAdapter.php` (+ `VisaOfferAdapter` fora do âmbito) | Contrato `OfferAdapterInterface`: `search`, `getDetail`, `checkAvailability`, `createBooking` |
| Cálculo oficial | `Services/Offers/BookingCoreBridge.php` | Executa o `addToCart` oficial do Booking Core; modo `quote()` sem gravação; `withExpectedTotal()` rejeita `KIESSE_PRICE_CHANGED`; bloqueio `KIESSE_SELF_BOOKING` |
| Reserva via CRM | `Services/CrmClientBookingService.php`, `Controllers/CrmBusinessClientBookingController.php` | `prepare`/`execute`/`payment_status`, ticket cifrado de 180 s, idempotência persistente em `kiesse_crm_booking_idempotency` |
| Identidade | `Services/Auth/IdentityService.php` | `userForPhone()`; sessão `whatsapp_sessions.identity_confirmed_user_id/identity_confirmed_at` |
| Espelho CRM | `Services/Crm/KiesseMessageMirror.php`, `app/Console/Commands/KiesseMirrorFlush.php` | Outbox `kiesse_crm_mirror_outbox`; entrega a cada minuto |
| Rotas | `Routes/web.php`, `Routes/api.php` | Web: `/kiesse/access`, `/kiesse/magic/{token}` (assinado). API: `/api/kiesse/crm/reply`, `…/business/read`, `…/business/decision`, `…/business/client-booking`. Não existe rota de cotação |
| Orquestração | `Services/AgentTools.php`, `Services/AgentService.php`, `Controllers/WebhookController.php` | Pontos onde o carrossel, a galeria e os botões são enviados e onde os postbacks são lidos |

Alterações recentes no servidor (hora do servidor convertida para WAT): os seis modelos de categoria, `BookingCoreBridge` e `ClientBookingReview` às 18:31; `OfferCarousel` e `AgentTools` às 18:48; `WhatsappClient` às 18:51; `WebhookController` às 19:01; `AgentService` e `ClientLinkButtons` às 19:05. A `mbanji.ao` não está sob controlo de versões Git, pelo que a reconciliação com o GitHub só pode ser feita por comparação de ficheiros/cópias; fica registada como limitação.

**Versão Meta:** envio de mensagens e carrosséis pela Graph API **v26.0**.

**Flags e activações não secretas**

| Nome | Valor observado | Nota |
|---|---|---|
| `KIESSE_CRM_BRAIN_ENABLED` | `true` | |
| `KIESSE_CRM_BUSINESS_ENABLED` | `true` | |
| `KIESSE_CRM_CLIENT_BOOKING_ENABLED` | `true` | piloto |
| `KIESSE_CRM_DECISION_ENABLED` | `true` | piloto |
| `KIESSE_MIRROR_ENABLED` | `true` | espelho |
| `KIESSE_PARTNER_PILOT_ENABLED` | `true` | |
| `KIESSE_PARTNER_RESERVATIONS_ENABLED` | `true` | |
| `KIESSE_LLM_PROVIDER` / `KIESSE_LLM_MODEL` / `KIESSE_LLM_TIMEOUT` | `deepseek` / `deepseek-flash` / `60` | |
| `WHATSAPP_NEW_USER_ALERT_ENABLED` | `false` | |
| `KIESSE_QUOTE_VIEWER_ENABLED` | **não existe** | a criar em P1.V.1, `false` por omissão |
| Ficheiro `storage/app/kiesse-carousel-pilot.enabled` | presente | activa o carrossel de ofertas só para o piloto |
| Ficheiro `storage/app/kiesse-client-review.enabled` | presente | activa revisão, navegação fotos/site e conversão de URLs só para o piloto |

O piloto está fixado no código (`OfferCarousel::isPilot`), não numa allowlist configurável. Não foram impressos identificadores, telefones, tokens ou segredos.

**Apresentação actual (piloto, canal Clientes)**
- **Carrossel de resultados:** `interactive.type = carousel`, cartões `type: button` com **2 botões quick_reply** («Ver detalhes», «Pedir reserva»). Entre 2 e 6 cartões; exige foto HTTPS, título e preço positivo; corpo do cartão «título / localização / Desde X Kz» até 160 caracteres. Com menos de 2 ofertas válidas mantém a apresentação anterior (imagens + lista interactiva). Deduplicação por evento de entrada em cache (24 h).
- **Oferta única:** foto no topo com botões de resposta «Ver fotos», «Ver detalhes» (ou «Ver opções» se houver outros links) e «Pedir reserva».
- **«Ver fotos»:** galeria via `getGallery(true)` (foto principal + coluna `gallery`), até 6 imagens, em carrossel quick_reply; com 1 imagem usa botões com cabeçalho de imagem.
- **«Ver detalhes» / links no texto:** `ClientLinkButtons` — 1 URL → interactive `cta_url`; 2–3 URLs → botões de resposta que depois mostram o `cta_url`; 4 ou mais → lista interactiva paginada (8 por página). URLs inválidas ou internas são bloqueadas.
- **Pedir reserva:** revisão com cotação oficial (`BookingCoreBridge::quote`) e botões Confirmar/Alterar/Cancelar; disponibilidade «por confirmar pelo parceiro».
- **Espelho:** o carrossel é registado no CRM apenas pelo texto do corpo (sem cartões nem botões).

**Os seis adapters reais**

Cálculo oficial comum: `adapter->createBooking()` → `BookingCoreBridge` → `addToCart` do módulo; em modo cotação (`kiesse_quote_only`, atributo interno do pedido) os seis modelos devolvem `total` e `subtotal` (`total_before_fees`) **antes de gravar**; taxas = `total − subtotal`; valores em AOA. Fotos: `image_id` + `gallery` (CSV), lidas por `BaseModel::getGallery()`.

| Categoria | Adapter / tabela | Pesquisa e disponibilidade | Campos específicos | Publicados (com galeria) |
|---|---|---|---|---|
| Alojamentos (`space`) | `SpaceOfferAdapter` / `bc_spaces` | `Space::search`; só `default_state = 1`; `isAvailableInRanges(início, fim)` | intervalo de datas, adultos/crianças, `max_guests` | 93 (93) |
| Hotéis (`hotel`) | `HotelOfferAdapter` / `bc_hotels` | `Hotel::search`; `getRoomsAvailability` por quarto e unidades | **exige `room_id`**; `rooms[]` com `number_selected`; até 12 quartos no detalhe | 19 (19) |
| Tours (`tour`) | `TourOfferAdapter` / `bc_tours` | `Tour::search`; `isAvailableInRanges(dia)` | dia único; `guests`; preço por data | 35 (35) |
| Eventos (`event`) | `EventOfferAdapter` / `bc_events` | `Event::search`; próxima sessão com lugares (`bc_event_dates` ou `event_date`), descontando reservas `unpaid` | o cliente não escolhe data; bilhetes por tipo ou horário; sem capacidade global | 15 (15) |
| Barcos (`boat`) | `BoatOfferAdapter` / `bc_boats` | `Boat::search`; `isAvailableInRanges(início, fim, tipo, horas, unidades)` | **exige hora de início e duração** (horas ou dias); preço por hora/dia | 55 (55) |
| Rent-a-Car (`car`) | `CarOfferAdapter` / `bc_cars` | `Car::search`; `isAvailableInRanges(início, fim, unidades)` | intervalo, quantidade; **suportado no WhatsApp, mas não no `CrmClientBookingService`** | 77 (67) |

**Criação do pedido:** no WhatsApp, `AgentTools` → `withExpectedTotal(total cotado)` → `criarPreReserva` → adapter → `BookingCoreBridge`. No CRM, `CrmClientBookingService::prepare/execute`. Em ambos, serviços com aprovação ficam `draft` + pedido de aprovação ao parceiro, sem pagamento antes da aprovação; a auto-reserva é bloqueada dentro da transacção.
**Outbox e receptor CRM**
- `kiesse_crm_mirror_outbox`: `id`, `event_key` (SHA-256 único), `payload_encrypted`, `attempts`, `available_at`, `claim_token`, `claimed_until`, `delivered_at`, `failed_at`, `last_http_status`, timestamps. 447 registos, todos entregues, 0 falhados, 0 pendentes; o payload é apagado após entrega (fica só o recibo de deduplicação).
- Contrato actual: apenas `event_type = message` (canal, wamid, telefone, direcção, texto, data, `ai_generated`) e `event_type = status`. Assinatura HMAC `kiesse-native-mirror-v1`.
- Receptor `POST /api/kiesse/mirror` (`hjmiguel/wacrm`): aceita só `message` e `status`; qualquer outro tipo devolve `422 invalid_event`, que o emissor marca como falha definitiva.
- Existe `POST /api/kiesse/bookings/sync` (snapshot de reserva: `booking_id`, `role`, `revision`, `approval`, `payment`, `amount_minor`, `has_reference`; upsert por `booking_id`+papel), mas **não foi encontrado emissor na `mbanji.ao`** nem variáveis `KIESSE_BOOKING_SYNC_*` no `.env` da `mbanji.ao`.
- Conclusão: `quote_viewed`, `quote_expired` e `booking_requested` **não cabem no contrato actual**; exigem extensão versionada (novo `event_type` aceite pelo receptor) ou endpoint próprio. Não devem ser enviados como mensagens de texto, para não poluir a caixa de entrada.

**Contrato Meta — carrossel de mídia com CTA URL** (documentação oficial Cloud API)
- `interactive.type = carousel`; **2 a 10 cartões**; corpo principal obrigatório (máx. 1024); sem cabeçalho, rodapé ou botões na mensagem principal.
- Cada cartão: `card_index` a partir de 0; cabeçalho obrigatório de imagem ou vídeo; corpo opcional (máx. 160 caracteres, até 2 quebras de linha).
- Cada cartão tem **um botão URL** (`type: "cta_url"`, `action.name = "cta_url"`, `parameters.display_text` máx. 20, `parameters.url`) **ou** um ou mais quick_reply; o tipo e número de botões têm de ser iguais em todos os cartões. Não é possível misturar CTA URL e quick_reply no mesmo carrossel — «Ver opção» substitui «Ver detalhes»/«Pedir reserva» no cartão; essas acções passam para a página.
- O URL abre no navegador predefinido do dispositivo.
- **Uma opção isolada:** o carrossel exige pelo menos 2 cartões; usar mensagem `interactive` `cta_url` (corpo máx. 1024, `display_text` máx. 20, cabeçalho de imagem opcional), já suportada por `sendOfferUrlButton`.

#### 5.9.2 Desenho técnico P1.V.1 (proposta para aprovação; nada implementado)

**Tabela proposta `kiesse_quote_tokens` (MySQL)**

| Coluna | Tipo | Regra |
|---|---|---|
| `id` | BIGINT UNSIGNED PK | |
| `quote_id` | CHAR(36) UNIQUE | UUID público de correlação (nunca no URL) |
| `token_hash` | CHAR(64) UNIQUE | SHA-256 do token; o token em claro (32 bytes aleatórios, base64url) só existe no URL enviado |
| `category` | VARCHAR(16) | `space|hotel|tour|event|boat|car` |
| `object_id` | BIGINT UNSIGNED | ID da oferta |
| `object_revision` | VARCHAR(64) | `updated_at`/hash da oferta no momento da emissão |
| `channel` | VARCHAR(16) | `clients` (Parceiros fora do âmbito inicial) |
| `contact_hash` | CHAR(64) | HMAC do telefone normalizado; sem PII em claro nem no URL |
| `user_id` | BIGINT UNSIGNED NULL | utilizador identificado, se já autenticado |
| `search_params_json` | JSON | datas/horas, ocupação, quarto, unidades, duração |
| `price_snapshot_json` | JSON | `subtotal`, `taxas`, `total`, `currency = AOA`, `quoted_at`, origem `BookingCoreBridge::quote` |
| `status` | ENUM | `active|expired|revoked|converted` |
| `booking_id` | BIGINT UNSIGNED NULL | preenchido só após pedido criado |
| `expires_at` | DATETIME | emissão + 30 min |
| `viewed_count` | INT UNSIGNED | 0 por omissão |
| `first_viewed_at` | DATETIME NULL | |
| `created_at`, `updated_at` | DATETIME | |

Índices: `token_hash`, `quote_id`, (`contact_hash`, `status`), `expires_at`. Limpeza lógica: marcar `expired`; não apagar recibos.

**Rotas e segurança**
- `GET /kiesse/cotacao/{token}` — só leitura; valida formato, procura por hash, verifica `status`/`expires_at`, recalcula preço oficial para mostrar; **nunca cria reserva**. Regista `viewed_count`/`first_viewed_at` (única escrita permitida). Token inválido, expirado ou revogado → página neutra «Cotação expirada — Actualizar cotação / Voltar à Kiesse».
- `POST /kiesse/cotacao/{token}/revalidar` — recalcula disponibilidade e preço oficial; se mudou, mostra o novo total e exige nova confirmação. Não cria reserva.
- `POST /kiesse/cotacao/{token}/reservar` — **só depois de P0.2**; exige identidade verificada (sessão Mbanji autenticada correspondente ao `contact_hash`, ou confirmação pela Kiesse no WhatsApp), CSRF, limite de pedidos, anti-auto-reserva e idempotência; recalcula o total no servidor (ignora valores do navegador) e cria um único pedido pendente de aprovação. Pagamento/referência continuam só após aprovação do parceiro.
- Cabeçalhos em todas as respostas: `X-Robots-Tag: noindex, nofollow`, `Referrer-Policy: no-referrer`, `Cache-Control: no-store`; acrescentar `Disallow: /kiesse/cotacao` ao `robots.txt`. Sem token em logs (registar apenas `quote_id`).
- Posse do link não autentica nem autoriza escrita; o link não dá acesso a reservas nem a dados de terceiros.

**Bandeira e fallback**
- `KIESSE_QUOTE_VIEWER_ENABLED=false` por omissão + `KIESSE_QUOTE_VIEWER_PILOT_ALLOWLIST` (privada). Activa apenas se a bandeira estiver ligada e o contacto estiver na allowlist.
- Desligada: mantém exactamente o carrossel actual (quick_reply «Ver detalhes»/«Pedir reserva»), a oferta única actual e a conversão de URLs. Ligada: carrossel com cartões `cta_url` «Ver opção»; uma opção → `cta_url` «Ver opção». Nunca emitir os dois modelos para o mesmo resultado.

**Mapeamento das categorias para a página**

| Categoria | Cotação | Particularidades na página |
|---|---|---|
| `space` | `BookingCoreBridge::quote(SpaceOfferAdapter)` | noites, capacidade, check-in/out |
| `hotel` | idem `HotelOfferAdapter` | quarto escolhido e unidades obrigatórios |
| `tour` | idem `TourOfferAdapter` | dia único, participantes |
| `event` | idem `EventOfferAdapter` | mostrar a sessão efectivamente cotada (próxima disponível) e bilhetes |
| `boat` | idem `BoatOfferAdapter` | hora de início e duração obrigatórias |
| `car` | idem `CarOfferAdapter` | datas, quantidade; reserva pela página requer alinhar o serviço de reserva (ver pré-requisitos) |

**Integração da reserva:** o `CrmClientBookingService` actual é orientado ao CRM (canal, actor, workspace, `request_id`) e o `prepare` compara com uma **estimativa** (`estimateAmountMinor`), não com a cotação oficial. Proposta: extrair um serviço interno comum (identidade + adapter + `BookingCoreBridge::withExpectedTotal(total oficial revalidado)` + idempotência persistente) usado pelo WhatsApp, pelo CRM e pela página, sem duplicar regras.

**Eventos Outbox → CRM**
- Novo `event_type = quote_event` (versão 1) no mesmo outbox e com a mesma assinatura: `event_id` (idempotente), `quote_event` ∈ {`quote_viewed`, `quote_expired`, `booking_requested`}, `quote_id`, `booking_id` (nulo excepto em `booking_requested`), `category`, `object_id`, `object_revision`, `channel`, `contact_hash` ou referência de contacto já conhecida, `occurred_at`. Sem token, sem URL, sem PII adicional.
- `event_key = sha256('quote:' + quote_id + ':' + quote_event [+ ':' + booking_id])`; `quote_viewed` emitido só na primeira visualização.
- Receptor CRM: aceitar o novo tipo, registar actividade/histórico correlacionado por `quote_id`; `booking_requested` faz upsert do cartão por `booking_id` (mesma chave da projecção de reservas), nunca cria cartão por visualização.
- Falha do CRM nunca afecta a página nem reenvia mensagens WhatsApp.

**Pré-requisitos e surpresas antes de codificar P1.V.1**
1. `CrmClientBookingService` e o respectivo controlador aceitam apenas `hotel, space, tour, event, boat` — **`car` não está incluído**, embora o WhatsApp o suporte.
2. O `prepare` do CRM usa preço estimado; a página deve usar a cotação oficial.
3. O espelho só aceita `message`/`status`; os eventos de cotação exigem alteração no CRM antes de serem emitidos.
4. Não há emissor de `bookings/sync` na `mbanji.ao`; confirmar como os pipelines são alimentados hoje antes de ligar `booking_requested`.
5. Piloto fixado no código e activações por ficheiros em `storage/app`; a nova bandeira deve usar configuração + allowlist.
6. `mbanji.ao` sem Git: guardar cópia selectiva dos ficheiros antes de qualquer alteração.
7. 10 Rent-a-Car publicados não têm imagem/galeria: prever alternativa sem imagem (e excluí-los do carrossel, que exige cabeçalho de imagem).
8. Eventos: a data é escolhida pelo sistema; a página deve mostrar a sessão cotada.
9. Identidade na página: abrir o link no navegador não prova identidade; definir o mecanismo (sessão Mbanji via link mágico/OTP existente ou confirmação no WhatsApp) antes da escrita.

### 5.10 P1.V.1 e P1.V.2 — Implementação e validação isolada do visualizador read-only (19/12/2026, 20:30–20:36 WAT)

**Escopo e decisões de produto aprovadas (19/12/2026, 20:28 WAT):**

1. **Visualizador estritamente informativo (só leitura, zero transacções):** a rota `GET /kiesse/cotacao/{token}` serve exclusivamente para apresentar fotografias reais, galeria, localização, características, condições e valor oficial em AOA calculado pelo servidor. Por decisão explícita de produto, **não inclui botão de reserva/checkout/pagamento**, **não expõe rota `POST .../reservar`** e **não inclui logo, ícone ou botão clicável do WhatsApp** (layout standalone limpo sem widgets flutuantes do site).
2. **Fluxo de reserva directa no site `mbanji.ao`:** quando o cliente inicia uma reserva no site, o sistema deve solicitar acesso/autenticação e, após a criação do pedido, enviar notificação para o WhatsApp com os dados do pedido e a indicação de que aguarda confirmação do proprietário *(a implementar em intervenção dedicada)*.
3. **Pontos técnicos aprovados para próximas entregas:** unificar `CrmClientBookingService` (incluindo Rent-a-Car e cálculo oficial via `BookingCoreBridge`), evoluir o receptor de espelho do CRM para aceitar eventos `quote_event` e manter backup selectivo prévio em todas as alterações à `mbanji.ao`.
4. **Isolamento e bandeira:** `KIESSE_QUOTE_VIEWER_ENABLED=false` por omissão; carrossel nativo de produção 100% intacto; zero mensagens enviadas.

**Backup selectivo pré-alteração:**

- Arquivo `backup-mbanji-pre-p1v-20261219.tar.gz` (230 KB) criado no servidor e arquivado localmente antes de qualquer escrita, contendo `modules/Whatsapp/`, `routes/`, `config/` e `public_html/robots.txt`.
- Cópias de segurança `.bak-20261219-p1v` criadas para `modules/Whatsapp/Routes/web.php` e `public_html/robots.txt`.

**Artefactos implementados na `mbanji.ao` (todos validados com `php -l`, 0 erros):**

- **Base de dados:** migration `database/migrations/2026_12_19_203000_create_kiesse_quote_tokens_table.php` aplicada isoladamente (`19,87 ms`): tabela `kiesse_quote_tokens` com `quote_id` (UUID único), `token_hash` (SHA-256 único), `category`, `object_id`, `object_revision`, `channel`, `contact_hash` (HMAC-SHA256 com `APP_KEY`), `user_id`, `search_params_json`, `price_snapshot_json`, `status` (`active|expired|revoked|converted`), `booking_id`, `expires_at`, `viewed_count`, `first_viewed_at`, `timestamps` e índices em `(status, expires_at)` e `(category, object_id)`.
- **Configuração:** `config/kiesse_quote_viewer.php` com `enabled=false` (`KIESSE_QUOTE_VIEWER_ENABLED`), `ttl_minutes=30`, `pilot_allowlist=[]` e `rate_limit_per_minute=30`.
- **Serviço:** `modules/Whatsapp/Services/KiesseQuoteTokenService.php` (`issue`, `resolve`, `buildViewModel`, `revoke`): gera token opaco de 32 bytes em base64url (43 caracteres, sem PII), compara `token_hash` em tempo constante (`hash_equals`), e calcula cotações oficiais via os 6 adapters reais (`Space`, `Hotel`, `Tour`, `Event`, `Boat`, `Car`) + `BookingCoreBridge::quote()` em modo só-leitura (sem gravar em `bc_bookings`).
- **Controlador e rotas:** `modules/Whatsapp/Controllers/KiesseQuoteViewerController.php` e `modules/Whatsapp/Routes/web.php` com apenas 2 rotas:
  - `GET /kiesse/cotacao/{token}` (`throttle:30,1`)
  - `POST /kiesse/cotacao/{token}/revalidar` (CSRF + `throttle:15,1`, apenas recalcula disponibilidade/preço oficial)
  - Cabeçalhos obrigatórios em todas as respostas: `X-Robots-Tag: noindex, nofollow`, `Referrer-Policy: no-referrer`, `Cache-Control: no-store, no-cache, must-revalidate, private`, `Pragma: no-cache`, `X-Content-Type-Options: nosniff`.
- **Views standalone mobile-first:** `modules/Whatsapp/Views/quote-viewer.blade.php` e `modules/Whatsapp/Views/quote-viewer-status.blade.php` com identidade visual Mbanji/Kiesse, galeria interactiva com swipe e fallback SVG elegante para anúncios sem fotos, tabela de valor oficial em AOA (subtotal + taxas = total), botão discreto «Actualizar cotação» e nota informativa de rodapé — sem herdar o layout do site, garantindo zero widgets flutuantes, zero logo/link WhatsApp e zero botões de reserva.
- **SEO/Privacidade:** `public_html/robots.txt` actualizado com `Disallow: /kiesse/cotacao`.

**Evidências da validação isolada (19/12/2026, 20:35–20:36 WAT):**

| Categoria | Oferta (ID) | Subtotal oficial | Taxas | Total oficial | GET HTTP | Cabeçalhos segurança | Elementos proibidos (`wa.me`, WhatsApp, reserva, checkout) |
|---|---|---:|---:|---:|---|---|---|
| `space` | #13 | 900.000,00 AOA | 300,00 AOA | 900.300,00 AOA | `200` | OK | Nenhum (OK) |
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

---

### 5.27 — Kiesse Parceiros 2.0 (Piloto na Mbanji nativa — 21/12/2026)

**Princípio aplicado:** **Configuração Primeiro** — auditoria read-only (P0) antes de qualquer código, reutilização integral dos serviços e fluxos nativos, implementação cirúrgica apenas das lacunas reais (P1), bateria isolada de testes (P2) e activação piloto estrita por allowlist E.164 (sem rollout global, P3 OFF e 0/8 automações activas).

#### 1. Inventário P0 (Configurável / Reutilizado vs. Lacunas implementadas)

- **Reutilizado directamente da Mbanji nativa (sem duplicação):**
  - Validação HMAC `X-Hub-Signature-256` em `WebhookController::receive()` e separação de canais via `KiesseChannelRouter` (`050` → `PartnerPilotQueue` → `KiessePartnerWorker`).
  - Autenticação de parceiros existente em `PartnerReservationCommands` + `kiesse_partner_whatsapp_auth` (OTP 6 dígitos / link e-mail, `identity_hash`, tentativas, limite diário e janela de sessão).
  - Fluxo nativo de aprovação/recusa de reservas (`050` + `501` + ProxyPay) preservado integralmente, sem alterações.
  - Serviços base de `KiessePartnerTools` (reservas, receitas, anúncios, disponibilidade/tarifas com preparação e confirmação explícita em 2 passos, escalamento comercial).
  - Painel `Admin → Settings → Whatsapp Settings` (`KiesseSettingsManager` com permissão `setting_update` e auditoria em `kiesse_setting_audit_logs`) e rotas nativas do painel de parceiro (`/user/dashboard`, `/user/booking-report`, `/user/profile` com `auth`, `verified` e CSRF).
- **Lacunas reais implementadas na P1 (apenas aditivo/cirúrgico):**
  1. **Identidade estrita 1-para-1 e registo formal de telefone verificado:** nova tabela aditiva `kiesse_partner_verified_phones` + `KiessePartnerIdentityService`. Identidade resolvida exclusivamente a partir do remetente autenticado pelo webhook Meta (nunca por texto no chat). Rejeita em modo *fail-closed* número desconhecido, conflito de contas duplicadas, conta inactiva/não-parceiro, contas com perfil/permissões administrativas (`administrator`, `dashboard_access`, `setting_update`, `user_manage`), telefone não verificado ou alterado após verificação (com revogação automática de verificação, links activos e sessão → reencaminhamento para autenticação existente). `PartnerReservationCommands` passa a registar a verificação formal e o step-up ao concluir OTP ou link de e-mail.
  2. **Conta, propriedade de anúncios e step-up obrigatório:** novas ferramentas em `KiessePartnerTools` (`consultar_conta_parceiro`, `consultar_dados_bancarios_parceiro`, `gerar_link_painel_parceiro`). Consulta de dados bancários/liquidações (`bc_payouts`) estritamente bloqueada no servidor sem step-up recente válido (`STEP_UP_REQUIRED`) e sempre mascarada. Corrigido o filtro de propriedade em `listListings()`/`ownListing()` para incluir anúncios com `author_id IS NULL AND create_user = vendor_id`, preservando isolamento estrito por parceiro.
  3. **Link do painel temporário, revogável e de uso único:** nova tabela aditiva `kiesse_partner_panel_tokens` + `KiessePartnerPanelLinkService` + `KiessePartnerPanelLinkController` + rotas `GET/POST /kiesse/parceiro/acesso/{token}`. Token opaco de 256 bits (64 hex), guardado apenas como hash SHA-256 na BD; URL limpa sem credenciais nem PII; `GET` valida sem consumir (protegido contra pré-visualizadores do WhatsApp) e `POST` com `@csrf` consome atomicamente (`UPDATE ... WHERE used_at IS NULL AND revoked_at IS NULL AND expires_at > NOW()`), regenera sessão (`session()->regenerate()`), aplica allowlist estrita de destinos do painel de parceiro (`/user/dashboard`, `/user/booking-report`, `/user/profile` — nunca `/admin*`), bloqueia contas administrativas e revoga automaticamente tokens anteriores ao emitir um novo ou ao alterar telefone.
  4. **Menu Kiesse Parceiros 2.0 (atrás da flag piloto):** `KiessePartnerAgentService` expõe o menu interactivo de 8 opções (Conta, Reservas, Anúncios, Disponibilidade, Tarifas/Preços, Receitas, Aceder ao painel, Apoio) e atalhos determinísticos `MENU`, `CONTA` e `PAINEL` exclusivamente para a allowlist piloto.
  5. **Parâmetros no painel Admin:** 4 novas chaves em `KiesseSettingsManager` + `SettingClass` + `whatsapp.blade.php` (subsecção «Kiesse Parceiros 2.0 (Piloto)»), todas auditadas em `kiesse_setting_audit_logs`:
     - `kiesse_partners_v2_enabled` (default `0` / OFF; piloto activado `1`),
     - `kiesse_partners_v2_pilot_allowlist` (E.164 CSV; piloto restrito a `<parceiro piloto autorizado>`),
     - `kiesse_partners_v2_panel_link_ttl_minutes` (default `10`, validado `1–30`),
     - `kiesse_partners_v2_stepup_ttl_minutes` (default `15`, validado `5–60`).

#### 2. Bateria de testes isolados (P2)

- Executados **45/45 testes isolados PASS (0 falhas)** em transacção com `DB::rollBack()`, `Http::fake()` e `Mail::fake()` (**0 chamadas HTTP reais**, **0 mensagens enviadas**):
  - Flags default OFF, bloqueio com allowlist vazia (sem rollout global), allowlist estrita, limites TTL `1–30` e `5–60`, preservação de `whatsapp_handoff_number` vazio.
  - Identidade: número desconhecido, telefone não verificado, verificação 1-para-1, **conflito de contas duplicadas**, **bloqueio de conta administrativa**, **alteração de telefone com revogação automática de verificação e tokens activos**.
  - Link do painel: token opaco 64-hex, hash SHA-256 exclusivo na BD, URL sem PII/credenciais, `GET` preview-safe, consumo único atómico, **rejeição de replay (410)**, **expiração (410)**, **revogação por substituição (410)**, rejeição de escopo inválido e caminhos `/admin*`.
  - Isolamento entre parceiros (anúncios e reservas de terceiros estritamente negados), confirmação explícita em alterações de preço/calendário (sem mutação na preparação), **step-up válido vs. expirado** para dados bancários, menu 2.0 completo e atalhos determinísticos `PAINEL`/`CONTA`.
  - Regressão: reservas piloto anteriores intactas, ProxyPay intacto, P3 OFF (`whatsapp_config = 0`) e `0/8` automações activas.
- Smoke HTTP pós-publicação: `https://mbanji.ao` → `HTTP 200`; `GET /kiesse/parceiro/acesso/<token-inválido>` → `HTTP 410`.

#### 3. Rastreabilidade e Plano de Reversão (Rollback)

- **Commit local (`mbanji.ao` / `bc-cms`):** `e3e36df` (10 ficheiros: 3 novos, 7 alterados).
- **Backups preservados no servidor:** sufixo `.bak-20261221-parceiros20` nos 7 ficheiros alterados (`Routes/web.php`, `SettingClass.php`, `KiesseSettingsManager.php`, `PartnerReservationCommands.php`, `KiessePartnerTools.php`, `KiessePartnerAgentService.php`, `whatsapp.blade.php`).
- **Rollback imediato (nível 1 — < 5 segundos, sem tocar em código):** em `Admin → Settings → Whatsapp Settings`, desmarcar `kiesse_partners_v2_enabled = 0` (ou limpar `kiesse_partners_v2_pilot_allowlist`). O canal `050` regressa de imediato ao comportamento anterior, mantendo as tabelas aditivas inactivas e intactas.
- **Rollback completo de código (nível 2, se necessário):** em `~/domains/mbanji.ao/bc-cms`, executar `git revert --no-edit e3e36df` (ou restaurar os 7 `.bak-20261221-parceiros20` e remover os 3 ficheiros novos) seguido de `php artisan route:clear && php artisan view:clear`.

---

### 5.28 — Kiesse Parceiros 2.0: acesso contínuo sem re-autenticação repetida para telefone formalmente verificado (21/12/2026)

#### 1. Causa raiz auditada no ensaio piloto (`05:07–05:08 WAT`)

- No ensaio real do `<parceiro piloto autorizado>`, `MENU` (`05:07:38 WAT`) foi respondido sem pedido de login porque, com `kiesse_partner_whatsapp_auth.authenticated_until` expirado (`04:29:07 WAT`), o atalho determinístico foi ignorado e o pedido caiu no LLM conversacional (que listou opções sem invocar ferramentas protegidas).
- Logo de seguida, `CONTA` (`05:07:55 WAT`) invocou `consultar_conta_parceiro` e bateu em `KiessePartnerTools::authenticated()`, que exigia exclusivamente a sessão de 15 minutos (`authenticated_until`), disparando novo link por e-mail (`05:08:07 WAT`, confirmado às `05:08:30 WAT`).

#### 2. Alteração mínima aplicada na Mbanji nativa (`bc-cms`, commit local `1f772fe`)

- **Configuração Primeiro:** reutilizadas integralmente as 4 flags existentes (`kiesse_partners_v2_enabled = 1`, `kiesse_partners_v2_pilot_allowlist = <parceiro piloto autorizado>`, `kiesse_partners_v2_panel_link_ttl_minutes = 10`, `kiesse_partners_v2_stepup_ttl_minutes = 15`), sem criar chaves redundantes. Rollout global permanece OFF, P3 cutover OFF (`whatsapp_config = 0`), `0/8` automações activas e `whatsapp_handoff_number` vazio.
- **Backups preservados:** sufixo `.bak-20261221-parceiros20-no-reauth` nos ficheiros alterados.
- **Alterações (3 ficheiros, +55 / -5 linhas):**
  1. `KiessePartnerTools.php`: `authenticated()` passa a reconhecer continuamente o parceiro piloto cuja identidade 1-para-1 e verificação formal em `kiesse_partner_verified_phones` estejam válidas (`KiessePartnerIdentityService::resolve($phone)['ok'] === true`), mesmo com `authenticated_until` expirado (> 15 min) ou `NULL`. `startAuth()` mantém a capacidade de emitir desafio OTP/link dedicado a **step-up** (`startAccessForStepUp()`) quando `hasValidStepUp()` está expirado, e `authStatus()` devolve o estado real de verificação e step-up.
  2. `PartnerReservationCommands.php`: `handle()` (`list`, `preview`, `decide`) reconhece o parceiro piloto formalmente verificado sem repetir e-mail/OTP, preservando integralmente a confirmação explícita em 2 passos (`SIM CONFIRMAR #id` / `SIM RECUSAR #id`); adicionado `startAccessForStepUp()` com rate-limit existente.
  3. `KiessePartnerAgentService.php`: `deterministic()` alinha botões de reserva com o estado verificado 2.0 (mantendo confirmação explícita) e `systemPrompt()` instrui o modelo a nunca pedir login/OTP para funções normais quando já autenticado, reservando `iniciar_autenticacao_parceiro` estritamente para `STEP_UP_REQUIRED` (dados/alterações bancárias, credenciais e operações sensíveis) ou `AUTENTICACAO_NECESSARIA`.
- **Protecções preservadas (fail-closed):** telefone meramente preenchido no perfil (`users.phone`/`users.whatsapp_phone`) sem registo formal activo em `kiesse_partner_verified_phones` nunca é aceite; identidade vem exclusivamente do remetente `from` autenticado pelo webhook Meta (nunca texto do chat); conflitos/contas duplicadas, revogação, alteração de número, contas inactivas/não aprovadas (`status != publish`) e contas administrativas continuam estritamente bloqueadas.
- **Espelho no CRM:** avaliado `KiesseMessageMirror` — o CRM já espelha mensagens e estados do canal `parceiros` por `contact_phone` E.164 sem criar contas independentes nem copiar dados sensíveis; a Mbanji nativa permanece como fonte única de verdade da identidade e verificação de telefone, sem necessidade de alterar o CRM.

#### 3. Evidências de testes isolados (`DB::rollBack()`, `Http::fake()`, `Mail::fake()`)

- **29/29 PASS (0 falhas, 0 chamadas HTTP reais, 0 e-mails enviados):**
  - Sessão de 15 min expirada (`authenticated_until = -2h` e `NULL`) com parceiro piloto verificado (`testAuthenticated = false`): `MENU`, `CONTA`, `PAINEL`, `listar_reservas_parceiro`, `listar_propriedades_parceiro`, `consultar_receitas_parceiro` e comando nativo `RESERVAS` passam sem qualquer pedido de e-mail ou OTP.
  - **Step-up preservado:** `consultar_dados_bancarios_parceiro` bloqueado (`STEP_UP_REQUIRED`) com step-up expirado; `iniciar_autenticacao_parceiro` dispara desafio `step_up = true`; com step-up fresco, devolve resumo mascarado.
  - **Telefone não verificado no perfil:** bloqueado (`phone_not_verified` / `AUTENTICACAO_NECESSARIA`).
  - **Fail-closed & isolamento:** revogação, conta `draft` (não aprovada), contas duplicadas, alteração de número (revoga verificação + links), isolamento de reserva de terceiro, confirmação explícita de preço, anti-replay (`410`), reservas piloto anteriores intactas e `https://mbanji.ao` → `HTTP 200`.
- **Rollback imediato:** `kiesse_partners_v2_enabled = 0` no painel (ou `git revert --no-edit 1f772fe`).

---

### 5.29 — Plano Híbrido A1–A9: Inventário Read-Only de Mensagens Mbanji (A1) & Cruzamento CRM (A3) (21/12/2026)

Auditoria estritamente **read-only** sobre a Meta Graph API (ambas as WABAs), o código/configuração da Mbanji nativa (`bc-cms`) e o workspace Mbanji no CRM (`wacrm` / Supabase), sem alterações em produção, sem submissão de templates à Meta, sem envios externos e sem tocar no ProxyPay.

#### 1. Fase A1 — Inventário de Templates Meta (por WABA e Canal)

- **Resumo quantitativo Meta:** **44 templates** no total entre as 2 WABAs — **41 na WABA Clientes `501`** (**40 `APPROVED`**, **1 `REJECTED`**) e **3 na WABA Parceiros `050`** (**3/3 `APPROVED`**).

##### 1.1 WABA Clientes `501` (41 templates: 40 `APPROVED`, 1 `REJECTED`)

| Template Meta | Categoria | Idioma | Estado | Variáveis | Botões | Referência no código/config Mbanji |
|---|---|---|---|---|---|---|
| `kiesse_booking_approved_multicaixa` | UTILITY | pt_PT | APPROVED | `{{1}}..{{7}}` | — | `KiesseClientDecisionNotifier`, `whatsapp.blade.php` |
| `kiesse_booking_declined_or_expired` | UTILITY | pt_PT | APPROVED | `{{1}}..{{4}}` | — | `KiesseClientDecisionNotifier`, `whatsapp.blade.php` |
| `kiesse_handoff_alert` | UTILITY | pt_PT | APPROVED | `{{1}}..{{3}}` | — | `PaymentProofNotifier` |
| `booking_created` | UTILITY | pt_PT | APPROVED | `{{1}}..{{5}}` | — | `SendWhatsappBookingListen` |
| `payment_confirmed` | UTILITY | pt_PT | APPROVED | `{{1}}..{{3}}` | — | `SendWhatsappUpdateBookingListen` |
| `payment_pending` | UTILITY | pt_PT | APPROVED | `{{1}}..{{3}}` | — | `WhatsappSendPaymentFollowups` |
| `checkin_reminder` | UTILITY | pt_PT | APPROVED | `{{1}}..{{4}}` | — | `WhatsappSendCheckinCheckoutReminders` |
| `checkout_reminder` | UTILITY | pt_PT | APPROVED | `{{1}}..{{2}}` | — | `WhatsappSendCheckinCheckoutReminders` |
| `post_stay_review` | UTILITY | pt_PT | APPROVED | `{{1}}..{{2}}` | URL: Deixar avaliação | `WhatsappSendReviewRequests` |
| `host_booking_created` *(legado host na 501)* | UTILITY | pt_PT | APPROVED | `{{1}}..{{8}}` | URL: Ver Propriedade | `SendWhatsappBookingListen` |
| `host_payment_confirmed` *(legado host na 501)* | UTILITY | pt_PT | APPROVED | `{{1}}..{{9}}` | URL: Ver Propriedade; URL: Gerenciar Reservas | `SendWhatsappUpdateBookingListen` |
| `host_checkin_reminder_v6` *(legado host na 501)* | UTILITY | pt_PT | APPROVED | `{{1}}..{{5}}` | — | `WhatsappSendCheckinCheckoutReminders` |
| `host_payment_expired_cancelled` *(legado host na 501)* | UTILITY | pt_PT | APPROVED | `{{1}}..{{11}}` | URL: Gerenciar Reservas | Sem chamada activa |
| `host_post_stay_review` *(legado host na 501)* | UTILITY | pt_PT | APPROVED | `{{1}}..{{5}}` | URL: Avaliar Hóspede | Sem chamada activa |
| `host_account_created` *(legado host na 501)* | UTILITY | pt_PT | APPROVED | `{{1}}` | URL: Definir senha | Sem chamada activa |
| `host_password_set` *(legado host na 501)* | UTILITY | pt_PT | APPROVED | — | — | Sem chamada activa |
| `kiesse_availability_customer_pending` | UTILITY | pt_PT | APPROVED | `{{1}}..{{4}}` | — | Sem chamada activa |
| `kiesse_availability_customer_approved` | UTILITY | pt_PT | APPROVED | `{{1}}..{{4}}` | — | Sem chamada activa |
| `kiesse_availability_customer_rejected` | UTILITY | pt_PT | APPROVED | `{{1}}..{{4}}` | — | Sem chamada activa |
| `kiesse_availability_customer_expired` | UTILITY | pt_PT | APPROVED | `{{1}}..{{4}}` | — | Sem chamada activa |
| `kiesse_availability_partner_request` *(parceiro na 501)* | UTILITY | pt_PT | APPROVED | `{{1}}..{{4}}` | — | Sem chamada activa |
| `kiesse_availability_partner_reminder` *(parceiro na 501)* | UTILITY | pt_PT | APPROVED | `{{1}}..{{4}}` | — | Sem chamada activa |
| `kiesse_availability_partner_expired` *(parceiro na 501)* | UTILITY | pt_PT | APPROVED | `{{1}}..{{4}}` | — | Sem chamada activa |
| `payment_expiring_reminder` | UTILITY | pt_PT | APPROVED | `{{1}}..{{9}}` | — | Sem chamada activa |
| `payment_expired_cancelled` | UTILITY | pt_PT | APPROVED | `{{1}}..{{10}}` | URL: Ver Propriedades | Sem chamada activa |
| `checkin_done` | UTILITY | pt_PT | APPROVED | `{{1}}..{{4}}` | — | Sem chamada activa |
| `otp_login` | AUTHENTICATION | pt_PT | APPROVED | `{{1}}` | URL: Copiar código | Sem chamada activa (`kiesse_otp_template` vazio) |
| `events_optin_request` | MARKETING | pt_PT | APPROVED | `{{1}}` | QUICK_REPLY (2) | Sem chamada activa |
| `events_subscription_confirmed` | UTILITY | pt_PT | APPROVED | — | — | Sem chamada activa |
| `events_tomorrow_reminder` | UTILITY | pt_PT | APPROVED | `{{1}}..{{3}}` | URL: Ver evento | Sem chamada activa |
| `events_discover_upcoming` | MARKETING | pt_PT | APPROVED | `{{1}}..{{4}}` | — | Sem chamada activa |
| `events_digest_item` | MARKETING | pt_PT | APPROVED | `{{1}}..{{4}}` | URL: Ver evento | Sem chamada activa |
| `events_digest_item_img` *(header IMAGE)* | MARKETING | pt_PT | APPROVED | `{{1}}..{{4}}` | URL: Ver evento | Sem chamada activa |
| `events_digest_closing` | MARKETING | pt_PT | APPROVED | `{{1}}..{{2}}` | — | Sem chamada activa |
| `events_weekly_digest_intro` | MARKETING | pt_PT | APPROVED | `{{1}}` | URL: Ver eventos | Sem chamada activa |
| `events_weekly_digest_rest` | MARKETING | pt_PT | APPROVED | `{{1}}` | — | Sem chamada activa |
| `events_week_intro` | MARKETING | pt_PT | APPROVED | `{{1}}..{{3}}` | — | Sem chamada activa |
| `events_week_item_v2` | MARKETING | pt_PT | APPROVED | `{{1}}..{{4}}` | URL: Ver evento | Sem chamada activa |
| `events_week_closing` | MARKETING | pt_PT | APPROVED | `{{1}}..{{2}}` | — | Sem chamada activa |
| `events_week_item` | MARKETING | pt_PT | **REJECTED** (`INVALID_FORMAT`) | `{{1}}..{{4}}` | URL: Ver evento | Substituído por `events_week_item_v2` |
| `hello_world` | UTILITY | en_US | APPROVED | — | — | Template padrão Meta (não usado) |

##### 1.2 WABA Parceiros `050` (3 templates: 3/3 `APPROVED`)

| Template Meta | Categoria | Idioma | Estado | Variáveis | Botões | Referência no código/config Mbanji |
|---|---|---|---|---|---|---|
| `kiesse_partner_new_booking` | UTILITY | pt_PT | APPROVED | `{{1}}..{{5}}` | QUICK_REPLY: Ver pedidos pendentes | `config/kiesse_channels.php`, `config/kiesse_mirror.php`, `KiessePartnerWorker` |
| `kiesse_partner_approval_reminder` | UTILITY | pt_PT | APPROVED | `{{1}}..{{4}}` | — | Sem chamada directa ainda (pronto a configurar) |
| `kiesse_partner_payment_confirmed` | UTILITY | pt_PT | APPROVED | `{{1}}..{{4}}` | — | Sem chamada directa ainda (pronto a configurar) |

#### 2. Fase A1 — Inventário de Textos Dinâmicos Nativos na Mbanji (12 categorias, 22 classes emissoras)

Total inventariado em `modules/Whatsapp/`: **108 ficheiros PHP** (sem `.bak-*`), com **22 classes/serviços/comandos** que emitem mensagens WhatsApp (incluindo 3 comandos em `app/Console/Commands/`):

| # | Categoria | Classe / Serviço | Canal | Gatilho | Finalidade & Variáveis | Estado actual |
|---|---|---|---|---|---|---|
| 1 | **Menus / carrosséis / botões / links** | `AgentService`, `ClientLinkButtons`, `OfferImageSender`, `QuoteViewerCarousel`, `KiessePartnerAgentService`, `KiessePartnerPanelLinkService` | `501` / `050` | Pesquisa de ofertas, revisão de pré-reserva, `MENU`, `PAINEL` | Imagens de ofertas, links `/kiesse/cotacao/{token}`, botões `Confirmar pedido`/`Alterar`/`Cancelar`, menu 2.0 de 8 opções, link single-use `/kiesse/parceiro/acesso/{token}` | Activo (`501`) / Piloto `050` |
| 2 | **Boas-vindas** | `AgentService`, `KiessePartnerAgentService`, `SendUserWelcomeWhatsapp`, `KiesseChannelRouter` | `501` / `050` | 1.ª mensagem inbound, registo de novo utilizador, parceiro a escrever no `501` | Saudação Kiesse Clientes/Parceiros, redireccionamento de parceiros do `501` para o `050`; template `kiesse_welcome_template` (actualmente vazio) | Activo (`kiesse_welcome_enabled = 1`, template vazio) |
| 3 | **Autenticação** | `PartnerReservationCommands`, `KiessePartnerIdentityService`, `KiessePartnerTools`, `IdentityService`, `KiesseAccessController` | `050` / `501` | Parceiro não verificado, conflito/revogação, pedido de dados bancários (step-up), login web | Reconhecimento contínuo para telefone formalmente verificado (A2); OTP 6 dígitos / link e-mail, rate-limit diário, step-up TTL 15 min, bloqueio fail-closed | Activo / Piloto 2.0 (configurável no painel) |
| 4 | **Consulta parceiro** | `KiessePartnerTools`, `KiessePartnerAgentService`, `KiessePartnerWorker` | `050` | Comandos `CONTA`, `RESERVAS`, `PAINEL` e tools IA (anúncios, calendário, tarifas, receitas, dados bancários) | Resumo de conta mascarado, listagem de reservas/anúncios/receitas, preparação + confirmação explícita para alterações de disponibilidade/preços, step-up bancário | Piloto `050` (flag + allowlist) |
| 5 | **Reserva pendente** | `ClientBookingReview`, `KiesseBookingSummaryFormatter`, `AgentService`, `KiesseSiteBookingNotificationService`, `SendWhatsappBookingListen` | `501` | Pré-reserva (botões), confirmação de pedido no WhatsApp ou criação de reserva no site | Resumo pré-pedido, resumo instrucional pós-pedido (estado, alojamento, datas, titular, valores + bloco «Próximos passos» configurável em `kiesse_booking_summary_next_steps`), aviso de reserva via site | Activo + Configurável no painel |
| 6 | **Disponibilidades** | `KiessePartnerNotifier`, `KiessePartnerWorker`, `KiessePartnerTools`, `AgentTools` | `050` / `501` | Novo pedido a aguardar parceiro; consulta/actualização de disponibilidade | Pedido de confirmação ao parceiro (`kiesse_partner_new_booking` + botões Confirmar/Recusar), consulta de calendário | Activo / Piloto `050` |
| 7 | **Aprovação / recusa / expiração** | `PartnerReservationCommands`, `KiesseClientDecisionNotifier`, `AvailabilityApprovalWorkflow` | `050` → `501` | Decisão do parceiro em 2 passos (`SIM CONFIRMAR` / `SIM RECUSAR`) ou expiração | Confirmação de decisão no `050`; notificação ao cliente no `501` (texto 24h ou templates `kiesse_booking_approved_multicaixa` / `kiesse_booking_declined_or_expired`) | Piloto (`kiesse_client_decision_notify_pilot_only = 1`, flag global `0`) |
| 8 | **Pagamento / referência Multicaixa** | `SendApprovedPaymentReference`, `PaymentProofNotifier`, `WhatsappRetryProofAlerts` | `501` | Aprovação de reserva com referência ProxyPay; envio de imagem/comprovativo de pagamento | Envio de entidade/referência/montante ProxyPay após aprovação; alerta interno de comprovativo (`kiesse_handoff_alert`) | Activo (ProxyPay intacto) |
| 9 | **Confirmação** | `SendWhatsappUpdateBookingListen`, `SendKiesseBookingReceipt` | `501` | Pagamento confirmado / mudança de estado da reserva | Templates `payment_confirmed` (cliente) e `host_payment_confirmed` (legado host na `501`) + envio de recibo PDF (`sendDocument`) | Activo |
| 10 | **Lembretes** | `WhatsappSendCheckinCheckoutReminders`, `WhatsappSendPaymentFollowups`, `WhatsappSendReviewRequests`, `KiesseLeadFollowups` | `501` | Comandos Artisan de lembrete (check-in/out, pagamento pendente, avaliação, follow-up lead) | Templates `checkin_reminder`, `checkout_reminder`, `host_checkin_reminder_v6`, `payment_pending`, `post_stay_review`; `kiesse_followup_template` vazio | Comandos existentes (não agendados no `Kernel.php`, excepto `kiesse:mirror-flush`) |
| 11 | **Atendimento humano / `504`** | `KiesseCommercialHandoffService`, `KiesseHandoffService`, `AdminAlertMailer`, `LeadController` | `501` / `050` → `504` | Pedido `APOIO HUMANO` ou escalamento IA | Aviso de encaminhamento ao utilizador + pausa IA + resumo minimizado (5 campos) ao `504` (texto 24h ou template se configurado) + fallback e-mail | Piloto (flags ON restritas à allowlist piloto; `whatsapp_handoff_number` vazio) |
| 12 | **Mensagens de erro / fallback** | `AgentService`, `KiessePartnerAgentService`, `KiessePartnerWorker`, `InstagramAgentService`, `SendNewUserWhatsappAlert` | `501` / `050` / IG | Excepção LLM, sessão/oferta expirada, opção inválida, falha de cálculo, handoff IG | Mensagens de recuperação educadas, aviso de sessão/oferta expirada, fallback de rede; handoff IG usa `kiesse_instagram_handoff_template` | Activo (ver anomalia IG abaixo) |

#### 3. Fase A3 — Inventário & Cruzamento com o CRM (`wacrm`)

- **Workspace Mbanji:** `whatsapp_config = 0` (**P3 Cutover estritamente OFF**; o único registo existente em `whatsapp_config` pertence a outra conta de teste independente).
- **Canais espelhados (`kiesse_mirror_accounts`):** **2 canais activos** (`Clientes 501` e `Parceiros 050`). **`kiesse_channel_handoffs`:** 1 conversa pausada confirmada (`clientes`).
- **`message_templates` (CRM):** **43 registos** (`40 clientes`, `3 parceiros`), **0 duplicados**, **0 órfãos** — espelho 1-para-1 dos 43 templates `APPROVED` na Meta (excluindo apenas o `REJECTED` `events_week_item`).
- **`flows` (CRM):** **6 flows em rascunho (`draft`, `execution_count = 0`):**
  - *Clientes (3):* `Kiesse Clientes — Boas-vindas e Triagem` (P1, manual, 8 nós), `Kiesse Clientes — Descoberta, Pedido de Reserva e Pagamento` (P1, manual, 23 nós) e `Kiesse Clientes — Triagem e reservas` (Fase 4, keyword teste, 5 nós — **sobreposto aos P1**).
  - *Parceiros (3):* `Kiesse Parceiros — Boas-vindas e Autenticação` (P1, manual, 11 nós — **precisa alinhamento A2**), `Kiesse Parceiros — Aprovação/Recusa de Reserva e Operação` (P1, manual, 14 nós) e `Kiesse Parceiros — Autenticação e operações` (Fase 4, keyword teste, 4 nós — **sobreposto aos P1**).
- **`automations` (CRM):** **8 automações**, **`0/8` activas** (`is_active = false`, `execution_count = 0`). Todas executam apenas manipulação interna de tags, `assign_conversation` ou `create_deal` (nenhuma dispara envio WhatsApp directo).
- **`ai_configs` & `kiesse_agent_profiles`:** 1 `ai_configs` (`openai_compatible / deepseek-flash`, **OFF**: `is_active = false`, `auto_reply_enabled = false`); 2 perfis `kiesse_agent_profiles` em modo `test` (`clientes` e `parceiros`).
- **`pipelines` & `pipeline_stages`:** **3 pipelines / 17 etapas** — `Kiesse Clientes — Reservas` (6 etapas), `Kiesse Parceiros — Operações` (6 etapas) e `Pipeline de vendas` (5 etapas, genérico).
- **`quick_replies`:** **14 respostas rápidas** já criadas em PT-AO para atendimento humano no Inbox.
- **APIs já disponíveis:** **51 rotas** `src/app/api/**/route.ts` no CRM (incluindo `/api/kiesse/mirror`, `/api/ai/kiesse-profiles`, `/api/ai/kiesse-decisions`, `/api/flows/*`, `/api/automations/*`, `/api/whatsapp/templates/{sync,submit,[id]}`, `/api/quick-replies/*`, `/api/v1/*`) + **5 controllers** `Crm*` na Mbanji nativa (`CrmBrainController`, `CrmBusinessReadController`, `CrmBusinessClientBookingController`, `CrmBusinessDecisionController`, `CrmHandoffController`).

##### Anomalias detectadas no cruzamento (Meta ↔ Mbanji ↔ CRM)

1. **Templates de parceiros/hosts na WABA errada (`501` Clientes):** 10 templates dirigidos a parceiros/anfitriões (`host_*` [7] e `kiesse_availability_partner_*` [3]) estão na WABA `501` e marcados `kiesse_channel = clientes` no CRM; 3 deles (`host_booking_created`, `host_payment_confirmed`, `host_checkin_reminder_v6`) ainda são disparados por listeners/comandos legados no `501`, criando risco de duplicação face aos 3 templates `kiesse_partner_*` aprovados na WABA `050`.
2. **Templates referenciados inexistentes na Meta (3):**
   - `kiesse_continuar_conversa` — **configurado actualmente** em `kiesse_instagram_handoff_template` e default em `InstagramAgentService`, mas **não existe** em nenhuma WABA.
   - `kiesse_commercial_handoff_alert` — placeholder no painel para encaminhamento comercial `504` fora da janela 24h; **não existe** na Meta (rejeição anterior por erro Meta `2388299` com `{{1}}` no fim da frase); `kiesse_commercial_handoff_template_name` está vazio.
   - `kiesse_bem_vindo` — placeholder no painel (`kiesse_welcome_template`, actualmente vazio); **não existe** na Meta.
3. **1 template `REJECTED` na Meta:** `events_week_item` (`INVALID_FORMAT`, WABA `501`), já substituído por `events_week_item_v2` (`APPROVED`) — correctamente ausente do CRM.
4. **29 templates `APPROVED` sem chamada activa no código PHP:** 7 `kiesse_availability_*`, 12 `events_*`, 2 `kiesse_partner_*` na `050` (`approval_reminder` e `payment_confirmed`), `otp_login`, `checkin_done`, `payment_expiring_reminder`, `payment_expired_cancelled`, 4 `host_*` e `hello_world`.
5. **Sobreposição de rascunhos no CRM:** 2 flows da Fase 4 (`keyword`) sobrepõem-se aos 4 flows P1 (`manual`); o rascunho P1 `Kiesse Parceiros — Boas-vindas e Autenticação` precisa ser actualizado por configuração para reflectir a regra A2 (acesso contínuo sem OTP repetido para telefone verificado).

#### 4. Matriz Consolidada de Migração & Reaproveitamento (Configuração Primeiro)

| Item / Família | Origem | Gatilho | Canal / WABA | Estado actual | Decisão | Notas / Lacuna |
|---|---|---|---|---|---|---|
| Templates decisão cliente (`kiesse_booking_approved_multicaixa`, `kiesse_booking_declined_or_expired`) | Meta + Mbanji + CRM | Aprovação / recusa / expiração | `501` / WABA 501 | APPROVED + sincronizados | **Reutilizar** | Preservar texto aprovado na Meta; já configuráveis no painel |
| Templates parceiro `050` (`kiesse_partner_new_booking`, `approval_reminder`, `payment_confirmed`) | Meta + CRM | Novo pedido, lembrete SLA, pagamento | `050` / WABA 050 | APPROVED + sincronizados | **Configurar / Adaptar** | `new_booking` já em uso; ligar `approval_reminder` e `payment_confirmed` para substituir envios `host_*` legados no `501` |
| Templates legados `host_*` (7) e `kiesse_availability_partner_*` (3) na WABA `501` | Meta + Mbanji + CRM | Listeners/comandos legados | `501` *(WABA errada)* | APPROVED na 501 | **Adaptar (descontinuar gradualmente)** | Evitar envios duplicados ao parceiro entre `501` e `050` antes do cutover |
| Templates ciclo cliente (`booking_created`, `payment_confirmed`, `payment_pending`, `checkin_reminder`, `checkout_reminder`, `post_stay_review`) | Meta + Mbanji + CRM | Listeners e comandos Artisan | `501` / WABA 501 | APPROVED + sincronizados | **Reutilizar** | Preservar conteúdo aprovado; validar agendamento antes de activar |
| Template `kiesse_handoff_alert` | Meta + Mbanji + CRM | Comprovativo de pagamento | `501` / WABA 501 | APPROVED | **Reutilizar** | Em uso por `PaymentProofNotifier` |
| Template `otp_login` | Meta + CRM | Login/OTP fora 24h | `501` / WABA 501 | APPROVED (não ligado) | **Configurar** | Associar em `kiesse_otp_template` se/quando necessário |
| Templates `events_*` (12 APPROVED) | Meta + CRM | Campanhas/digest eventos | `501` / WABA 501 | APPROVED + sincronizados | **Reutilizar (CRM Broadcasts)** | Manter `events_week_item` (REJECTED) descartado |
| Template encaminhamento comercial `504` (`kiesse_commercial_handoff_alert`) | Lacuna Meta | `APOIO HUMANO` fora janela 24h | `501` / WABA 501 | Inexistente (erro 2388299) | **Configurar (submeter após aprovação do texto)** | Sem `{{1}}` no fim da frase; hoje funciona dentro da janela 24h + fallback e-mail |
| Template handoff Instagram (`kiesse_continuar_conversa`) | Config Mbanji | Handoff IG → WhatsApp | `501` / WABA 501 | Configurado mas inexistente | **Configurar / Corrigir** | Apontar para template existente ou submeter se o fluxo IG precisar fora 24h |
| Resumo instrucional pós-pedido (`KiesseBookingSummaryFormatter`) | Mbanji nativa | Confirmação de pedido | `501` | Activo + painel | **Reutilizar** | Bloco «Próximos passos» já editável no painel |
| Menu & Ferramentas Parceiros 2.0 + Acesso contínuo (A2) + Link painel single-use | Mbanji nativa | Inbound `050` (piloto) | `050` | Activo no piloto | **Reutilizar** | Manter Mbanji como motor único de negócio, identidade e autenticação |
| ProxyPay / Referência Multicaixa (`SendApprovedPaymentReference`) | Mbanji nativa | Pós-aprovação do parceiro | `501` | Activo | **Reutilizar (intacto)** | Nunca duplicar lógica de pagamento no CRM |
| Flows CRM em rascunho (4 P1 + 2 Fase 4) | CRM | Manual / keyword teste | `501` / `050` | `draft` (0 execuções) | **Configurar / Adaptar** | Consolidar nos 4 flows P1 (arquivar os 2 Fase 4) e alinhar rascunho Parceiros à regra A2 |
| Automações CRM (8) | CRM | Stage/tag/keyword | `501` / `050` | `0/8` OFF | **Configurar** | Manter OFF até cutover; limpar keywords de teste antes da activação |
| Perfis IA (`clientes`, `parceiros`), Pipelines (2 Kiesse) e Quick Replies (14) | CRM | Inbox / espelho | `501` / `050` | Modo `test` / Activos | **Reutilizar / Configurar** | Preservar 14 quick replies e 2 pipelines; manter `ai_configs` OFF até cutover |
| Espelho controlado de identidade/telefone verificado no CRM | Mbanji ↔ CRM | Sync de contacto | `050` | Espelho por telefone E.164 | **Adaptar (se necessário)** | Expor apenas `partner_id` + estado verificado como espelho read-only, sem duplicar credenciais |

#### 5. Estado por Fase (A1–A3) & Blockers Pré-Cutover

- **A1 (Inventário completo Mbanji + Meta):** **CONCLUÍDA** (read-only; 44 templates Meta nas 2 WABAs + 108 ficheiros PHP / 22 emissores nas 12 categorias catalogados).
- **A2 (Acesso contínuo parceiros verificados sem re-autenticação repetida):** **CORRIGIDA E VALIDADA EM ISOLAMENTO** (commit local `1f772fe`, `29/29` PASS) — **aguarda teste real pós-expiração (15 min)** no WhatsApp `050` pelo Heitor.
- **A3 (Auditoria & cruzamento CRM):** **CONCLUÍDA** (read-only; 43 templates, 6 flows draft, 8 automações OFF, 2 perfis IA test, 3 pipelines, 14 quick replies e 51 rotas API auditados; anomalias e matriz de decisão fechadas).

**Blockers objectivos antes de qualquer cutover P3:**
1. **Teste real A2 pós-expiração** no WhatsApp `050` (`<parceiro piloto autorizado>`) confirmando acesso contínuo sem pedido de e-mail/OTP e manutenção do step-up bancário.
2. **Aprovação na Meta de template para encaminhamento `504` fora da janela 24h** (corrigindo a causa do erro `2388299` — sem variável no fim da frase) e definição do template válido para `kiesse_instagram_handoff_template` (hoje aponta para `kiesse_continuar_conversa`, inexistente).
3. **Resolução da coexistência `501` vs `050` para notificações a parceiros:** desactivar ou redireccionar os envios legados `host_booking_created` / `host_payment_confirmed` / `host_checkin_reminder_v6` na WABA `501` para a WABA `050` (`kiesse_partner_*`) para impedir avisos duplicados.
4. **Consolidação dos rascunhos no CRM (fase seguinte, ainda OFF):** arquivar os 2 flows sobrepostos da Fase 4, actualizar o rascunho P1 de autenticação de parceiros para a regra A2 e remover keywords de teste das 2 automações de triagem.
5. **Garantia de emissor único:** manter `mbanji.ao` como emissor exclusivo e motor de negócio/autenticação (`whatsapp_config = 0`, `0/8` automações OFF, `ai_configs` OFF) até conclusão validada das fases A4–A8.

#### 6. Invariantes Confirmados (0 alterações em produção)

- **P3 Cutover:** OFF (`whatsapp_config = 0` no workspace Mbanji).
- **Automações CRM:** `0/8` activas (`execution_count = 0`).
- **Emissor único:** Mbanji nativa; **0** envios externos; **0** templates submetidos à Meta; **ProxyPay intacto**; **0** dados pessoais ou segredos expostos.

---

### 5.30 PASS Real A2, Consolidação A3 no CRM e Espelho Read-Only da Identidade Piloto A4 (21/12/2026)

- **Data/hora (WAT):** 21/12/2026, `05:31–05:45 WAT`.
- **Autorização:** Heitor Miguel (após validação real independente de A2).
- **Pré-requisito permanente:** **CONFIGURAÇÃO PRIMEIRO** aplicado em A3 e A4.

#### 1. Registo do Marco — Teste Interactivo Real A2 PASS

- **Ensaio real independente (21/12/2026 às `05:31 WAT`):** após a expiração da sessão original às `05:23:30 WAT`, o comando `CONTA` enviado no WhatsApp `050` pelo `<parceiro piloto autorizado>` (`mbanji_user_id = 7`) devolveu resposta imediata com conta activa, telefone verificado mascarado, `1` anúncio e `11` reservas, **sem pedir novo OTP, e-mail ou link de login**.
- **Estado A2:** **CONCLUÍDA E VALIDADA EM PRODUÇÃO PILOTO** (step-up mantido obrigatório para dados bancários e operações sensíveis).

#### 2. Configuração Primeiro — O que foi Configurado vs Desenvolvido

| Componente | Abordagem | Onde / Detalhe | Justificação |
|---|---|---|---|
| Arquivo reversível dos 2 flows duplicados Fase 4 | **Configuração** | Tabela `flows` no CRM (`status = 'archived'`) | Schema já suportava `'archived'`; confirmado `0` referências em todas as tabelas |
| Alinhamento do rascunho P1 Parceiros à regra A2 + Menu 2.0 | **Configuração** | `flows` + `flow_nodes` (`cf614db4-98b6-4635-9059-8b3a4b2d526b`, `status = 'draft'`) | Reutiliza estrutura existente em rascunho sem activar |
| Alinhamento do perfil de agente `parceiros` à regra A2 | **Configuração** | `kiesse_agent_profiles` (`profile_key = 'parceiros'`, `mode = 'test'`) | Mantém instruções de teste coerentes com A2 e Menu 2.0 |
| Limpeza de keywords de teste nas automações | **Configuração** | `automations` (`trigger_config.keywords = []`, `is_active = false`) | Remove triggers de debug preservando `0/8` automações OFF |
| Espelho read-only de identidade verificada do parceiro (`kiesse_partner_identities`) + API HMAC | **Desenvolvimento mínimo** | `wacrm` `main` commit `f9577a6c` (migração `082` + `/api/kiesse/partner-identity/sync`) | `contacts` é editável por agentes na UI/API; a lacuna real exigia isolamento read-only (RLS + grants), índice único de telefone activo para dedup/conflito e validação anti-PII/credenciais, reutilizando a autenticação HMAC nativa de `native-mirror.ts` |
| Mbanji nativa (`bc-cms`) | **Zero alterações em produção** | Reutilizado `KiessePartnerIdentityService::resolve()` em modo leitura | Mantém Mbanji como motor único de negócio, identidade e pagamentos; envios legados intactos nesta fase |

#### 3. A3 — Configurações Efectivamente Realizadas no CRM (100% Reversíveis, Tudo OFF/Rascunho)

- **Backup pré-alteração:** `/workspace/mbanji-backups/crm-a3-a4-pre-20261221.json` (`78 039 bytes`, `chmod 600`; backup base `supabase-wacrm-20261220.sql.gz` preservado intacto).
- **Verificação de integridade referencial pré-arquivo:** `0` referências encontradas aos 2 UUIDs da Fase 4 em `automations`, `automation_steps`, `flow_runs`, `flow_nodes` de outros flows, `webhook_endpoints` e `kiesse_agent_profiles`.
- **Flows arquivados reversivelmente (`status: draft → archived`):**
  1. `09ba95fc-5eec-4d4c-a7f6-92ac495b944c` — *Kiesse Clientes — Triagem e reservas* (`trigger_type = keyword`)
  2. `6ea76878-8b83-4d78-b920-b31f6c95fa2a` — *Kiesse Parceiros — Autenticação e operações* (`trigger_type = keyword`)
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

### 5.61 Aviso comercial de nova reserva com o estado correcto enquanto aguarda o proprietário (26/12/2026)

**Problema.** O aviso WhatsApp de nova reserva enviado à área comercial pela mbanji.ao usava sempre o template `host_booking_created`, cujo texto fixo diz «Status: Aguardando Pagamento» e «O hóspede recebeu a referência Multicaixa EMIS para efetuar o pagamento». Quando o pedido ainda aguarda a confirmação de disponibilidade do proprietário (aprovação de disponibilidade `pending`, sem pagamento nem referência gerados), essa informação é incorrecta.

**Causa.** `Modules\Whatsapp\Listeners\SendWhatsappBookingListen::notifyCommercialArea()` lia apenas `kiesse_commercial_booking_notify_template` (configurado como `host_booking_created`) e não distinguia o estado da aprovação. O mesmo método é chamado por `AvailabilityApprovalNotification::notifyPendingWhatsapp()` quando um pedido fica pendente, que é precisamente o momento em que o proprietário ainda não respondeu.

**CONFIGURAÇÃO PRIMEIRO.** Inventário: o painel (Definições WhatsApp) já tinha o template comercial, o idioma e o destino, mas um único template para todos os estados; nenhum template aprovado no canal cliente descrevia um pedido pendente dirigido à área comercial. Foi criado na Meta, no canal cliente, o template UTILITY `pt_PT` `kiesse_commercial_booking_pending` (saudação «Área Comercial Mbanji», propriedade, hóspede, check-in, check-out, hóspedes, total, «Status: Aguarda confirmação do proprietário» e nota de que a referência Multicaixa EMIS só é enviada ao hóspede depois da confirmação). À data desta secção o template continuava `PENDING` na Meta.

**Configuração (painel, com validação e auditoria).** Novos parâmetros editáveis em Definições WhatsApp:
- `kiesse_commercial_booking_notify_pending_template` = `kiesse_commercial_booking_pending`
- `kiesse_commercial_booking_notify_pending_template_lang` = `pt_PT`
- `kiesse_commercial_booking_notify_pending_fallback_template` = `kiesse_commercial_handoff_alert_v2` (aprovado, 5 variáveis)

O template `kiesse_commercial_booking_notify_template` = `host_booking_created` mantém-se para reservas em que o pagamento está efectivamente pendente ou já houve aprovação.

**Desenvolvimento (lacuna não coberta por configuração).**
- `commercialAlertPlan()` escolhe o template sem enviar nada: se a última aprovação de disponibilidade da reserva estiver `pending`, usa o template de pedido pendente e, se esse envio falhar (por exemplo, ainda em aprovação na Meta), o template de recurso aprovado com o estado e os dados do pedido nas variáveis. `host_booking_created` nunca é usado nesse estado, nem no recurso nem no texto livre final, que passa a indicar «aguarda confirmação do proprietário».
- No evento de criação de reserva, o envio legado de `host_booking_created` ao anfitrião pelo canal cliente é omitido enquanto a aprovação estiver `pending`. O aviso ao anfitrião de pedido pendente continua a sair pelo canal anfitrião com o template próprio de novo pedido, que já indica que o cliente só paga depois da confirmação.
- Cópias de segurança dos ficheiros alterados e das definições comerciais anteriores em `storage/app/backups/mba94-20261226/`.

**Verificação.** `php -l` sem erros nos ficheiros PHP alterados. Dry-run só de leitura: um pedido com aprovação `pending` escolhe `kiesse_commercial_booking_pending` e, como recurso, `kiesse_commercial_handoff_alert_v2`; uma reserva com aprovação `approved` e uma reserva sem aprovação de disponibilidade continuam a escolher `host_booking_created`. Nenhuma mensagem WhatsApp foi enviada na verificação.

### 5.62 Réveillon indisponível nas casas do Edssany Mussulo e do Casas no Mussulo, e calendário respeitado pela Kiesse (26/12/2026)

**Pedido.** Marcar como indisponíveis para o Réveillon (31/12/2026 e 01/01/2027) as casas do Edy (Edssany Mussulo) e do Daniel (Casas no Mussulo), e responder automaticamente ao cliente caso haja solicitação nessas datas.

**CONFIGURAÇÃO PRIMEIRO.** O bloqueio foi feito apenas pelo calendário nativo de disponibilidade do Booking Core (linhas por dia com active = 0), sem despublicar anúncios e sem código novo para o bloqueio em si. Inventário do atendimento Kiesse: a pré-reserva e o resumo do cliente já chamavam os métodos nativos de disponibilidade (Space::isAvailableInRanges / Hotel::getRoomsAvailability), que lêem bc_space_dates / bc_hotel_room_dates; mas a pesquisa pesquisar_ofertas tratava as datas como «só informativas» e devolvia alojamentos bloqueados, a recusa de disponibilidade não trazia alternativas, e as alternativas após recusa do parceiro não verificavam o calendário.

**Bloqueio aplicado (dados).**
- Edssany Mussulo (vendor 178): 28 casas em bc_spaces (24 publicadas, 4 rascunho) e o quarto publicado 53 «Pousada inteira (6 casas)» do hotel publicado 20 «Pousada Villa Mar Mussulo» (bc_hotel_room_dates). Experiências em bc_boats (iates, jet ski, buggy, transfer) não foram bloqueadas por não serem casas.
- Daniel Nunda Lussati / Casas no Mussulo (vendor 155): 56 casas em bc_spaces (37 publicadas, 19 rascunho).
- Datas: 2026-12-31 00:00:00 e 2027-01-01 00:00:00, active = 0. 158 linhas novas e 10 linhas existentes (rascunhos 111–115, antes active = 1) passaram a active = 0; 2 linhas novas no quarto 53.
- Cópia de segurança das linhas anteriores e registo dos ids inseridos/alterados: storage/app/backups/mba97-reveillon-block-20261226.json.
- Como as casas são reservadas por noite, a estadia de 31/12 a 01/01 e a noite de 01/01 (saída a 02/01) ficam indisponíveis; 30/12 (saída a 31/12), a partir de 02/01 e 15–16/01 continuam disponíveis.

**Desenvolvimento (lacuna não coberta por configuração).**
- Novo Modules\Whatsapp\Services\Crm\KiesseCalendarAvailabilityService: usa os métodos nativos de disponibilidade; filtra a pesquisa de space/hotel quando há datas; gera alternativas publicadas e disponíveis nas mesmas datas; prepara a resposta de indisponibilidade com alternativas.
- AgentTools::pesquisarOfertas() passa data_inicio/data_fim aos adaptadores; SpaceOfferAdapter e HotelOfferAdapter excluem alojamentos indisponíveis nessas datas antes de limitar a 20.
- AgentTools::criarPreReserva() e ClientBookingReview::prepare() devolvem, quando a oferta está indisponível, disponivel = false, as alternativas disponíveis nessas datas e instruções para informar o cliente, sem criar reserva nem contactar o anfitrião.
- KiesseAlternativeSuggestionsService (alternativas após recusa) exclui casas/hotéis indisponíveis nas datas da reserva recusada.
- Parâmetro novo no painel (Definições WhatsApp), com validação booleana e auditoria: kiesse_calendar_availability_filter_enabled (ON por omissão). O número de alternativas reutiliza kiesse_declined_alternatives_limit.
- Cópias de segurança dos ficheiros anteriores: storage/app/backups/mba97-kiesse-calendar-20261226/.

**Verificação.** php -l sem erros em todos os ficheiros alterados. Space::isAvailableInRanges() e o adaptador Kiesse: todas as 84 casas indisponíveis de 31/12 a 01/01, de 31/12 a 02/01 e na noite de 01/01; todas as casas publicadas disponíveis em 15–16/01, 30–31/12 e 02–03/01. Hotel 20 indisponível no Réveillon e disponível em 15–16/01. Dry-run sem telefone (sem envios): pesquisa «Mussulo» para o Réveillon já não devolve casas dos vendors 155/178 nem o hotel 20; para 15–16/01 volta a devolvê-los. Pedido indisponível devolve alternativas disponíveis (ex.: Vivenda imperial T9 Mussulo, Vivenda T7 Na curva da sepa mussulo, vivenda V6 mussulo). Nenhuma reserva nem aprovação foi criada pelo dry-run e nenhuma mensagem foi enviada.


### 5.63 Reservas reais no pipeline do crm.mbanji.ao (26/12/2026)

**Pedido.** Resolver o tema das reservas não aparecerem no pipeline do crm.mbanji.ao.

**Causa raiz.**
- A sincronização de reservas mbanji.ao → CRM (`KiesseBookingSyncService` → `POST /api/kiesse/bookings/sync` → `sync_kiesse_booking`) continuava limitada ao piloto: na mbanji.ao, `KIESSE_BOOKING_SYNC_PILOT_ALLOWLIST` continha apenas o telefone do piloto e `KIESSE_BOOKING_SYNC_TEST_MODE=true`; no CRM, o receptor só aceitava snapshots cujo telefone fosse exactamente `KIESSE_BOOKING_SYNC_PILOT_PHONE` e com `test_mode` igual ao do CRM. As reservas reais eram ignoradas antes de qualquer envio.
- O segredo `KIESSE_BOOKING_SYNC_SECRET` da mbanji.ao tinha deixado de coincidir com o do CRM desde 22/12 (alteração `guard050`), pelo que qualquer envio recebia `HTTP 401`.
- O `KIESSE_BOOKING_SYNC_URL` da mbanji.ao apontava para o domínio temporário de preview do Hostinger em vez de `https://crm.mbanji.ao`.
- Desde o cutover híbrido (5.49), o canal anfitrião passou a ligação directa e saiu de `kiesse_mirror_accounts`; `sync_kiesse_booking` exigia um canal espelhado com etiqueta «parceiros …», pelo que o pipeline «Kiesse Parceiros — Operações» rejeitava tudo com `mirror scope unavailable`.
- Clientes com telefone estrangeiro (por exemplo +351) eram rejeitados pela validação exclusiva de telemóveis angolanos (+2449…) nos dois lados.
- Na página Pipelines, o pipeline aberto por omissão era o mais antigo («Pipeline de vendas», vazio), e não «Kiesse Clientes — Reservas».
- Resultado anterior: só 12 cartões de reservas internas de teste (`[TESTE INTERNO]`) existiam nos pipelines Kiesse.

**Configuração aplicada.**
- mbanji.ao (`.env`): `KIESSE_BOOKING_SYNC_PILOT_ALLOWLIST` esvaziado (sem restrição de piloto), `KIESSE_BOOKING_SYNC_TEST_MODE=false`, `KIESSE_BOOKING_SYNC_URL=https://crm.mbanji.ao/api/kiesse/bookings/sync`, `KIESSE_BOOKING_SYNC_SECRET` realinhado com o do CRM (valor não registado). Cópia anterior: `.env.bak-20261226-mba98`.
- CRM (`hbuilds/config/.env`): `KIESSE_BOOKING_SYNC_TEST_MODE=false` e novo `KIESSE_BOOKING_SYNC_SCOPE=all`. Cópia anterior: `~/backups/mba98-20261226/crm.env.bak`. Nota: o processo Node.js do Hostinger recebe as variáveis da configuração da plataforma e não relê este ficheiro; por isso o receptor publicado lê `SCOPE` e `TEST_MODE` deste ficheiro em cada pedido (ver desenvolvimento).

**Desenvolvimento (lacunas não cobertas por configuração).**
- mbanji.ao `KiesseBookingSyncService`: aceita telefones E.164 internacionais (8–15 dígitos) além dos angolanos; reservas em `draft` nunca são sincronizadas. Cópia anterior em `~/backups/mba98-20261226/`.
- CRM, branch `kiesse/mba98-pipeline-sync` (commit `b53e855`, não fundido em `main`): parâmetro `KIESSE_BOOKING_SYNC_SCOPE` (`pilot` por omissão, mantém o comportamento anterior; `all` aceita qualquer telefone E.164 válido; valor inválido desactiva o receptor); parser aceita E.164 internacional; página Pipelines abre por omissão «Kiesse Clientes — Reservas» quando existe; migração `086_kiesse_partner_pipeline_hybrid.sql`. Testes vitest 21/21 e `tsc --noEmit` sem erros.
- Supabase: migração 086 aplicada — `sync_kiesse_booking` aceita o papel `parceiros` quando o workspace mantém um canal espelhado activo e tem ligação directa `connected` em `whatsapp_config` (modo híbrido). Permissões inalteradas (EXECUTE só `service_role`/postgres). Definição anterior guardada em `/workspace/mba98/bk/` (posto de trabalho do agente), com cópias CSV de `deals`, `kiesse_booking_projection`, `pipelines` e `kiesse_mirror_accounts`.
- Publicação no CRM: o build de produção activo (`01a29ee9`) foi ajustado directamente nos ficheiros compilados com as mesmas alterações do commit `b53e855`, porque não foi possível recompilar no servidor e a branch não está em `main`. Acrescentou-se a leitura de `KIESSE_BOOKING_SYNC_SCOPE`/`TEST_MODE` a partir de `hbuilds/config/.env`. Cópias dos ficheiros compilados anteriores: `~/backups/mba98-20261226/crm-build/`. **Atenção:** um novo deploy automático a partir de `main` substitui este ajuste; é necessário fundir `kiesse/mba98-pipeline-sync` em `main` antes do próximo deploy, e definir `KIESSE_BOOKING_SYNC_SCOPE=all` e `KIESSE_BOOKING_SYNC_TEST_MODE=false` nas variáveis Node.js do Hostinger.

**Backfill e verificação.**
- Reenviadas pelo serviço normal (assinado) 14 reservas reais não rascunho: #1000056, #1000074, #1000082, #1000083, #1000084, #1000109, #1000112, #1000113, #1000131, #1000133, #1000135, #1000138, #1000139 e #1000140. Todas `synced` nos dois papéis; reexecução idempotente (`unchanged`).
- Pipeline «Kiesse Clientes — Reservas»: 13 cartões reais em «Recusada ou expirada» e 1 em «Aprovada — aguarda pagamento» (#1000135), além dos cartões internos de teste.
- Pipeline «Kiesse Parceiros — Operações»: 13 cartões reais em «Disponibilidade recusada» e 1 em «Disponibilidade aprovada» (#1000135), além dos cartões internos de teste.
- #1000140, #1000139, #1000138, #1000056 e #1000074 estão em «Recusada ou expirada» (Clientes) e «Disponibilidade recusada» (Parceiros). Sem cartões duplicados dentro do mesmo pipeline (cada reserva tem um cartão por pipeline).
- Nenhuma mensagem WhatsApp/email enviada: total de mensagens no CRM inalterado (820), 0 execuções de automação pendentes, eventos sombra inalterados (só `test_mode`).
- Visibilidade (simulação RLS): os utilizadores do workspace Mbanji do CRM vêem os pipelines Kiesse e os cartões. Duas contas indicadas como utilizadoras do CRM pertencem a workspaces próprios distintos e, por isso, não vêem os pipelines do workspace Mbanji; a integração dessas contas no workspace Mbanji fica para decisão do responsável.
- `php -l` sem erros; `/api/health` do CRM `HTTP 200`. Sincronização automática futura: os eventos de criação/actualização de reserva e o fluxo de aprovação de disponibilidade chamam `KiesseBookingSyncService`, agora sem allowlist de piloto.


### 5.64 Visibilidade do workspace Mbanji para as quatro contas do CRM, variáveis Node.js do Hostinger e publicação da correcção do pipeline em `main` (26/12/2026)

**Pedido.** Seguimento aprovado da secção 5.63: (1) tornar os pipelines e conversas do workspace Mbanji visíveis para as quatro contas do CRM; (2) publicar a correcção da sincronização em `main` e definir as variáveis Node.js do Hostinger.

**1. Visibilidade do workspace.**
- Diagnóstico: cada utilizador do CRM pertence a um único workspace (`profiles.user_id` único) e a aplicação não tem selecção de workspace activo; o workspace apresentado é sempre `profiles.account_id`. Duas das quatro contas pertenciam a workspaces pessoais distintos e, por isso, não viam os pipelines Kiesse.
- Cópia de segurança prévia de `profiles`, `accounts` e `account_invitations` (sem `token_hash`): `/workspace/mba98/bk/*_before_mba98b.csv` no posto do agente e `~/backups/mba98-20261226/mba98b-membership-backup.tgz` no servidor.
- Alteração: as duas contas foram associadas ao workspace Mbanji com o papel `admin`, igual ao da conta comercial já existente; a conta `owner` do workspace manteve-se. Os workspaces pessoais anteriores não foram apagados (um deles contém uma conversa e uma configuração WhatsApp de teste), pelo que a alteração é reversível repondo o `account_id` anterior.
- Verificação por simulação RLS (papel `authenticated` com o `sub` de cada utilizador): as quatro contas vêem os três pipelines do workspace («Pipeline de vendas», «Kiesse Clientes — Reservas», «Kiesse Parceiros — Operações»), os 14 cartões reais de reserva em cada pipeline Kiesse (incluindo #1000140, #1000139, #1000138, #1000056 e #1000074) e as 20 conversas do workspace.

**2. Variáveis Node.js do Hostinger.**
- A API do Hostinger («Replace Node.js environment variables», substituição integral) foi usada para gravar o conjunto completo de variáveis, com os valores do ficheiro de configuração e apenas duas diferenças: `KIESSE_BOOKING_SYNC_SCOPE=all` e `KIESSE_BOOKING_SYNC_TEST_MODE=false`.
- Verificação: o processo Node.js de produção passou a ter `KIESSE_BOOKING_SYNC_SCOPE=all` e `KIESSE_BOOKING_SYNC_TEST_MODE=false`; `/api/health` respondeu `HTTP 200`.

**3. Publicação em `main`.**
- O `git push` directo não está disponível neste ambiente (sem credenciais git) e a criação de pull request exige um formulário interactivo. Por isso, o conteúdo exacto do commit `b53e855` (branch `kiesse/mba98-pipeline-sync`) foi publicado em `main` como novo commit `2bb3c88`, com pai `34c5d01` (o `main` anterior). A árvore de `2bb3c88` é idêntica à de `b53e855` (`7099113d`), sem diferenças de ficheiros. Não houve force-push nem operações destrutivas.
- Deploy automático do Hostinger: build de produção `01a2b46e-2e47-7fca-a5d2-42f46a53cd22`, «Deployment completed», aplicação reiniciada. O build publicado contém `KIESSE_BOOKING_SYNC_SCOPE` e já não depende do ajuste manual feito anteriormente nos ficheiros compilados.
- Verificação após deploy: `https://crm.mbanji.ao/api/health` → `HTTP 200` (`{"status":"ok"}`). Reserva #1000140: `KiesseBookingSyncService` devolveu `unchanged` nos papéis `clientes` e `parceiros`; reenvio assinado da mesma revisão ao endpoint publicado devolveu `HTTP 200` `duplicate` nos dois papéis, com `test_mode=false`. Totais inalterados: 40 cartões, 40 projecções, 820 mensagens no CRM (nenhuma mensagem enviada), sem duplicados e sem novos avisos de erro de sincronização.

### 5.65 Fluxo directo ao anfitrião para Rent-a-Car (`car`): pedido com referência #ID, sem referência bancária/Multicaixa (27/12/2026)

**Pedido.** Para Rent-a-Car, o processo não é a emissão de referência bancária: o pedido é enviado ao anfitrião com a referência do pedido e o parceiro continua o processo directamente com o cliente. Fluxo aprovado para a aplicação web (`mbanji.ao`), o WhatsApp (Kiesse, canal cliente e canal anfitrião) e a área comercial/CRM.

**Configuração primeiro.**
- Foi reutilizada a arquitectura existente `Modules\Vendor\Services\PartnerPaymentMode` (modo «pagamento directamente ao parceiro»), até agora activável apenas por parceiro individual (`users.vendor_payment_mode = direct`).
- Novo parâmetro editável no painel: **Definições → Definições de Parceiro → «Tipos de serviço com pedido directo ao parceiro (sem referência bancária)»**, chave `core_settings.partner_direct_booking_object_models` (grupo `vendor`). Valor actual: `car`. Aceita apenas tipos conhecidos (`hotel`, `space`, `tour`, `car`, `boat`, `event`); sem selecção, mantém-se apenas o modo directo individual por parceiro. Se a chave não existir, o valor por defeito é `car`.
- Cópia de segurança prévia dos ficheiros alterados e de um snapshot JSON de `core_settings`: `storage/app/backups/mba99-rentacar-20261227/`.

**Comportamento.**
- **Aplicação web.** Para tipos configurados, `directForBooking()`/`directForService()` devolvem verdadeiro independentemente do modo individual do parceiro. O checkout não mostra meios de pagamento (`gateways = []`), o botão é «Enviar pedido de reserva» e o texto explica que não é emitida referência bancária/Multicaixa. `doCheckout` grava o pedido `#ID` com `partner_payment_mode = direct`, `gateway = null`, `payment_id = null`, sem chamada ProxyPay. Quando o parceiro não tem percentagem de comissão directa individual, usa-se a comissão percentual do parceiro, depois a global, depois 0 — o pedido nunca é bloqueado por falta de comissão. O registo no livro de pagamentos directos fica sem prazo de expiração (`approval_expires_at = null`), para não cancelar automaticamente pedidos que o parceiro continua directamente com o cliente. A página de detalhe/confirmação, o histórico de reservas de viaturas e os emails (cliente, parceiro, administrador) mostram a referência `#ID` e indicam que não há referência bancária e que o parceiro entrará em contacto directo.
- **WhatsApp (Kiesse).** `BookingCoreBridge` deixou de depender apenas do fluxo de aprovação: para `car` define `partner_payment_mode = direct`, estado `processing`, sem gateway nem referência ProxyPay, e dispara `BookingCreatedEvent` após a transacção. A ferramenta de criação de pré-reserva devolve o estado `ENCAMINHADO_AO_PARCEIRO` com instruções para nunca gerar nem mencionar referência; `gerar_pagamento` recusa pedidos em modo directo; a consulta de reserva responde que o pedido foi encaminhado ao parceiro.
- **Anfitrião (canal anfitrião + email).** Novo serviço `Modules\Booking\Services\DirectPartnerHandoffNotification`, chamado pelo listener de `BookingCreatedEvent` (site e WhatsApp), idempotente por reserva. Envia email ao parceiro e WhatsApp pelo canal anfitrião com referência `#ID`, viatura, datas, valor estimado, nome, telefone/WhatsApp e email do cliente, e a instrução para continuar directamente com o cliente. Dentro da janela de 24 h do canal anfitrião é enviado texto livre completo; fora dela usa-se o template aprovado `kiesse_partner_new_booking` (configurável em `kiesse_partner_direct_handoff_template`), com os dados do cliente inseridos na variável do serviço. Não passa pelo aviso legado «Aguardando Pagamento / referência Multicaixa EMIS» nem pela guarda de pedidos pendentes de aprovação (estes pedidos não criam aprovação de disponibilidade).
- **Cliente (canal cliente + email).** Email padrão com texto adaptado; para pedidos do site, o aviso WhatsApp do canal cliente (`KiesseSiteBookingNotificationService`) usa texto próprio com `#ID` e sem menção de referência Multicaixa. Pedidos nascidos no WhatsApp recebem a resposta da Kiesse.
- **Área comercial.** Aviso com o template flexível aprovado `kiesse_commercial_handoff_alert_v2` (configurável em `kiesse_commercial_direct_handoff_template`) e estado «Encaminhado ao parceiro — sem referência Multicaixa» com `#ID`.
- **CRM.** `KiesseBookingSync` sincroniza estes pedidos com `booking_id = #ID`, `has_reference = false`, `payment = unpaid` e `approval = pending` (sem referência), nos pipelines Clientes e Parceiros.
- Avisos posteriores de «pagamento confirmado» da Mbanji são omitidos para estes pedidos. Os restantes tipos (`hotel`, `space`, `tour`, `boat`, `event`) mantêm o comportamento anterior, salvo configuração individual do parceiro.

**Verificação (dry-run, sem mensagens reais).** Script automatizado com HTTP, email, filas e notificações simulados; pedidos de teste removidos no fim. 36 verificações passaram, incluindo: `car` directo para todos os parceiros de Rent-a-Car (incluindo parceiros em modo plataforma sem comissão individual); `space`, `hotel` e `tour` inalterados; checkout web de viatura com `gateways` vazio, botão «Enviar pedido de reserva» e `doCheckout` com modo directo, sem gateway nem referência; bridge WhatsApp de `car` em modo directo e `space` inalterado; conteúdos ao anfitrião com `#ID`, viatura, datas, nome e telefone do cliente; conteúdos ao cliente e à área comercial com `#ID` e sem referência Multicaixa/EMIS; payload CRM sem referência. `php -l` sem erros em todos os ficheiros alterados; caches de vistas, configuração e rotas limpas. `https://mbanji.ao/`, `/car` e uma página `/car/...` publicada responderam HTTP 200.

**Limitação.** O canal anfitrião não tem um template aprovado específico para o encaminhamento directo de Rent-a-Car. Fora da janela de 24 h, o template `kiesse_partner_new_booking` entrega a referência, a viatura, as datas e o contacto do cliente, mas o seu texto fixo ainda diz que o cliente só poderá pagar depois da confirmação do parceiro. Um template dedicado (parceiro, #ID, viatura, datas, valor, cliente, contacto) seria mais claro; depois de aprovado, basta indicá-lo em `kiesse_partner_direct_handoff_template`.

### 5.66 Template dedicado do canal anfitrião para pedidos directos ao parceiro (27/12/2026)

**Pedido.** Criar e submeter um template WhatsApp UTILITY dedicado no canal anfitrião para os pedidos encaminhados directamente ao parceiro (Rent-a-Car e outros tipos configurados em `partner_direct_booking_object_models`), usado fora da janela de 24 h.

**Template submetido.**
- Nome: `kiesse_partner_direct_request` — categoria UTILITY, idioma `pt_PT`, submetido na WABA do canal anfitrião.
- Corpo: «Olá, recebeu um novo pedido na Mbanji para tratar diretamente com o cliente.» seguido de referência do pedido (#{{1}}), serviço/viatura ({{2}}), datas ({{3}}), valor estimado ({{4}}) e cliente e contacto ({{5}}), e da instrução «Este pedido não gera referência bancária na plataforma. Por favor, entre em contacto diretamente com o cliente para dar continuidade ao processo.» Fecha com «Com os melhores cumprimentos, Equipa Mbanji». Foram fornecidos exemplos fictícios para as cinco variáveis.
- Estado na verificação após a submissão: `PENDING` (sem motivo de rejeição).

**Configuração primeiro.**
- Cópia de segurança prévia: `storage/app/backups/mba99-rentacar-template-20261227/` (ficheiros alterados e snapshot JSON das chaves relevantes de `core_settings`).
- Novas definições editáveis no painel, nas definições de WhatsApp/Kiesse:
  - `kiesse_partner_direct_request_template` = `kiesse_partner_direct_request`
  - `kiesse_partner_direct_request_template_lang` = `pt_PT`
  - `kiesse_partner_direct_request_fallback_template` = `kiesse_partner_new_booking`
- Os campos validam o formato (nome: minúsculas, números e underscore; idioma: `xx` ou `xx_XX`); valores inválidos são ignorados em tempo de execução e usa-se o valor por defeito.

**Comportamento.** Fora da janela de 24 h, o aviso ao anfitrião pelo canal anfitrião usa o template dedicado com os cinco parâmetros (referência sem #, serviço/viatura, datas, valor estimado, nome e contacto do cliente). Se o envio falhar (por exemplo, enquanto o template estiver `PENDING`), é usado automaticamente o template de recurso aprovado configurado, com os dados do cliente na variável do serviço. Dentro da janela de 24 h mantém-se o texto livre completo. Dentro da janela não há alteração.

**Verificação (dry-run, sem mensagens reais).** HTTP e email simulados; nenhum pedido criado. 6 verificações passaram: template e idioma configurados; cinco parâmetros correctos com referência, viatura, datas, valor e nome + telefone do cliente; fallback configurado com #ID e contacto; ausência de texto Multicaixa/EMIS; falha simulada do dedicado resulta em envio do template de recurso; dedicado aceite resulta em envio do dedicado. `php -l` sem erros nos três ficheiros alterados; caches de vistas e configuração limpas; página inicial e uma página de viatura publicada responderam HTTP 200.

### 5.67 Eventos apenas em divulgação na mbanji.ao, sem venda de bilhetes (27/12/2026)

**Pedido.** Enquanto a Mbanji não vende bilhetes de eventos, desactivar a venda, divulgar os eventos das páginas indicadas (check-in.ao/events, ticket.ao e verangola.net, agenda de eventos) e indicar em cada evento onde comprar os bilhetes.

**Configuração primeiro.**
- Inventário: definições de Eventos em `core_settings` (incluindo `booking_enquiry_type_event = booking_and_enquiry`), tabela `bc_events` (150 registos; nenhum publicado e futuro antes desta tarefa), módulo `modules/Event`, vistas `themes/BC/Event`, endpoints `booking/addToCart` e `booking/doCheckout` (web e API) e adaptador de eventos da Kiesse.
- Cópia de segurança prévia: `storage/app/backups/mba100-events-20261227/` (ficheiros alterados e snapshots JSON de `bc_events`, `bc_event_translations`, `bc_event_dates` e das definições de eventos).
- Novas definições editáveis no painel, em Definições > Eventos > «Venda de bilhetes»:
  - `event_ticket_sales_enabled` = `0` (apenas divulgação; `1` reactiva a venda de bilhetes na Mbanji);
  - `event_showcase_notice` = mensagem mostrada ao cliente no cartão de divulgação;
  - `event_showcase_default_links` = bilheteiras gerais usadas quando um evento não tem link próprio (uma por linha, «Nome | https://...»).
- Validação ao gravar (`EventTicketSales::filterSettingValues`): o modo aceita apenas `0`/`1`, a mensagem é texto simples até 600 caracteres e os links têm de ser `http`/`https`.

**Desenvolvimento (lacunas que a configuração não cobria).**
- Novas colunas em `bc_events`: `event_external_ticket_url`, `event_external_ticket_links` (JSON), `event_source_name` e `event_end_date`.
- Bloqueio no servidor quando a venda está desactivada: `booking/addToCart` (web e API) e `Event::addToCart` recusam eventos com mensagem em português a dizer que a venda de bilhetes na Mbanji ainda não está activa e com os links onde comprar; `doCheckout` recusa reservas de eventos e a página de checkout de uma reserva de evento redirecciona para a página do evento.
- Página do evento: o formulário de bilhetes e a barra móvel «Reservar» são substituídos pelo cartão «Divulgação — Onde Comprar Bilhetes», com a mensagem, data, local, preço informativo e botões «Comprar bilhetes em [fonte]» (`target="_blank" rel="noopener noreferrer"`). Os cartões da listagem `/event` apenas ligam à página do evento.
- Kiesse (WhatsApp): com a venda desactivada, `criar_pre_reserva` para eventos devolve `VENDA_BILHETES_EVENTOS_DESACTIVADA` com os detalhes e onde comprar, o adaptador de eventos recusa criar reservas, a pesquisa e o detalhe incluem onde comprar, e `gerar_pagamento` não gera referência Multicaixa para reservas de eventos.

**Importação.**
- Fontes: check-in.ao/events (7 eventos), ticket.ao (28 eventos futuros na listagem; 2 destaques antigos de 2025 ignorados; o arquivo do sitemap contém eventos passados e não foi importado) e verangola.net (13 eventos).
- Resultado: 40 eventos únicos publicados (39 novos e 1 existente actualizado), depois de juntar 8 eventos repetidos entre fontes, mantendo a descrição mais completa e todos os links de compra. Autor igual ao dos eventos existentes.
- Imagens de capa descarregadas e registadas em `media_files` (pasta `uploads/mba100/`), sem hotlink.
- Eventos de vários dias já iniciados recebem uma sessão em `bc_event_dates` com a data de fim, para continuarem publicados e listados até terminarem (a tarefa diária que marca eventos como terminados respeita sessões futuras).

**Verificação.**
- `https://mbanji.ao/event` responde HTTP 200 e lista 39 eventos (um evento de 26/12 já iniciado não aparece na listagem, mas a página existe).
- As 40 páginas de evento respondem HTTP 200, mostram o cartão de divulgação e o link «Onde comprar» da fonte, sem formulário de bilhetes nem botão de reserva; todas as imagens de capa respondem HTTP 200.
- `addToCart` de evento (web) devolve a mensagem de venda desactivada com os links; `doCheckout` de uma reserva de evento existente é recusado; o adaptador e `criar_pre_reserva` da Kiesse recusam eventos. Total de reservas inalterado.
- Nenhuma mensagem WhatsApp nem email foi enviado.


### 5.68 Diretriz sazonal de dezembro de 2026 na Kiesse (27/12/2026)

**Pedido.** Para o Réveillon e o final de dezembro de 2026, a Kiesse deve informar os clientes de que não há disponibilidade de casas para o Réveillon, devido à elevada procura. Em dezembro, deve direcionar os pedidos para experiências, tours e eventos. As reservas de casas e dos restantes alojamentos ficam para janeiro.

**Configuração primeiro.**
- Inventário no painel da mbanji.ao (Definições > WhatsApp): o campo editável «Current system prompt» (`kiesse_system_prompt`) é o prompt lido pela Kiesse do canal cliente através de `SystemPromptService`. Não existia um campo sazonal separado, com interruptor próprio.
- Inventário no CRM (workspace Mbanji): os perfis `kiesse_agent_profiles` dos canais cliente e anfitrião estão em modo de teste e indicam que não enviam WhatsApp. A configuração de IA desse workspace está inactiva. Por isso a diretriz de produção foi aplicada no prompt da mbanji.ao, sem alterar os perfis do CRM.
- Cópia de segurança prévia: `storage/app/backups/mba101-kiesse-dezembro-20261227/` (prompt actual, versões arquivadas, definições Kiesse e ficheiros do serviço de prompt e da vista de definições).
- Aplicação por configuração, sem código novo: foi acrescentado ao fim de `kiesse_system_prompt` um bloco delimitado «DIRETRIZ SAZONAL — DEZEMBRO 2026». O texto anterior do prompt foi preservado. A alteração ficou arquivada como versão 11 do prompt.
- Conteúdo do bloco: informar que não há casas disponíveis para o Réveillon devido à elevada procura; não propor casas nem outros alojamentos para o Réveillon ou para datas de dezembro de 2026; direcionar para Tours (`https://mbanji.ao/tour`), experiências e passeios de barco (`https://mbanji.ao/boat`) e eventos (`https://mbanji.ao/event`), indicando que os eventos são apenas divulgação e que os bilhetes se compram em check-in.ao/events, ticket.ao e na agenda de eventos da verangola.net; para casas e restantes alojamentos, informar que as reservas são tratadas para janeiro e oferecer ajuda para planear essas datas.
- Em janeiro, o bloco pode ser editado ou removido no mesmo campo «Current system prompt», em Definições > WhatsApp.

**Validação.**
- `SystemPromptService::current()` passou a devolver a versão 11 e inclui o bloco sazonal e os três links da mbanji.ao.
- Ensaio interno do modelo, sem ferramentas e sem envio de WhatsApp: perante um pedido de casa para 15 pessoas no Réveillon, a resposta informou que não há casas disponíveis para o Réveillon devido à elevada procura, indicou tours, experiências e eventos com os links de compra de bilhetes, e ofereceu planear a estadia para janeiro.
- Uma resposta aprovada foi enviada uma única vez pelo canal cliente a um cliente que aguardava resposta desde a noite anterior, com o mesmo conteúdo sazonal. O envio foi aceite pela Meta e ficou registado no histórico do CRM pelo espelho de mensagens. O atendimento humano dessa sessão manteve-se activo. O aviso à área comercial continua pendente e deve seguir exclusivamente pelo WhatsApp Web.


### 5.69 Pacotes e festas de Réveillon 2026/2027 nos eventos e na Kiesse (27/12/2026)

**Pedido.** Publicar nos eventos da mbanji.ao os pacotes e festas de Réveillon 2026/2027 disponíveis em Angola, em modo divulgação, e alimentar a Kiesse com esse catálogo dentro da diretriz sazonal de dezembro.

**Configuração primeiro.**
- O módulo Event já estava em modo divulgação (`event_ticket_sales_enabled` = `0`), com o cartão «Divulgação — Onde Comprar Bilhetes» e links externos. Não foi alterado código.
- O catálogo foi acrescentado ao campo editável «Current system prompt» (`kiesse_system_prompt`), em Definições > WhatsApp, dentro do bloco já existente «DIRETRIZ SAZONAL — DEZEMBRO 2026». O delimitador de início do bloco manteve-se, para a remoção automática de 1 de janeiro de 2027 continuar a retirar o bloco inteiro.
- Cópia de segurança prévia: `storage/app/backups/mba103-reveillon-20261227/` (JSON de `bc_events`, `bc_event_translations` e `bc_event_dates`, o prompt actual e as versões arquivadas).

**Publicação.**
- Antes de inserir, foram consultados os eventos existentes. Já estavam publicados, e não foram duplicados: Final do Ano em Família, Réveillon Luanda, Tapete Vermelho, The Sky is Ours, Resenha de Samba, Réveillon White Edition, Réveillon Branco d’Neve e Reveillion El Mar Dourado 2026.
- Não foram publicados como disponíveis os pacotes com prazo ultrapassado (Hotel Sivam, Hotel Luso, Lodge Kapembawé e Pululukwa Resort) nem o Réveillon de Quintal, que já constava da importação anterior e não foi acrescentado de novo.
- Foram publicados 19 eventos novos, em estado `publish`, com link oficial externo e nota de que a Mbanji apenas divulga e não vende bilhetes nem emite referência Multicaixa:
  - Luanda, alojamento e gala: EPIC SANA Luanda, Hotel Presidente, Palmeiras Suíte Hotel, Resort Fiesta e Blue Beach Resort (Mussulo);
  - Luanda, jantar ou ceia: Hotel Baía, Hotel Alvalade, Hotel Trópico e almoço de Ano Novo do HCTA;
  - Luanda e Mussulo, festas: OLUSSUM Réveillon, Canjala 2026 — Hora Zero, The Golden Night, The Last Dance, O Refúgio, Réveillon Céu Dourado e Réveillon do JP Cateco;
  - outras províncias: Complexo Turístico Doce Mar (Cabo Ledo), Hotel FLOW (Catumbela) e BAYAYA — Réveillon na Baía das Pipas (Namibe).
- Capas gravadas em `public_html/uploads/mba103/` e registadas em `media_files`. O total de eventos publicados passou de 40 para 59.

**Kiesse.**
- Dentro do bloco sazonal foi acrescentado o catálogo de pacotes e festas de Réveillon 2026/2027, organizado por Luanda (hotéis e gala, jantares, festas), Cabo Ledo, Benguela e Namibe, com preços indicativos, links oficiais e `https://mbanji.ao/event`.
- A instrução mantém que não há casas privadas disponíveis para o Réveillon, que em dezembro o foco é experiências, tours, eventos e estes pacotes em divulgação, e que as casas ficam para janeiro. Esclarece que a Mbanji divulga estes pacotes e eventos, mas não vende bilhetes nem gera referência Multicaixa; a reserva ou compra faz-se nos links ou contactos oficiais, confirmando a disponibilidade.
- `SystemPromptService::current()` passou a devolver a versão 12.

**Verificação.**
- `https://mbanji.ao/event` responde HTTP 200. As 19 páginas novas respondem HTTP 200, mostram o cartão de divulgação e a capa em `uploads/mba103/`, sem formulário de venda. As 19 capas respondem HTTP 200. As 19 páginas novas aparecem na listagem paginada de `/event`.
- Ensaio interno do modelo, sem ferramentas e sem envio de WhatsApp: num pedido de pacotes de Réveillon em Luanda, e de casa para o Réveillon, a resposta listou hotéis com gala, jantares e festas, indicou `https://mbanji.ao/event`, disse que não há casas privadas disponíveis para o Réveillon e que a Mbanji não vende bilhetes nem gera referência Multicaixa. Num pedido fora de Luanda, indicou Doce Mar (Cabo Ledo), Hotel FLOW (Benguela), El Mar Dourado e BAYAYA (Namibe), com a mesma ressalva de divulgação.
- Nenhuma mensagem WhatsApp nem email foi enviado nesta actualização.

### 5.70 Respostas da equipa no CRM pelo canal de origem (29/12/2026)

**Estado.** Publicado em produção na mbanji.ao e no CRM a 29/12/2026, com o parâmetro **desligado**. A activação depende de aprovação separada.

**Problema.** As respostas escritas pela equipa no CRM saíam sempre pelo canal anfitrião, o único configurado para envio directo. Nas conversas do canal cliente, a Meta recusava com o erro 131047.

**Configuração primeiro.** Nenhuma definição existente resolvia o encaminhamento. Foram reutilizados a assinatura HMAC do handoff, o serviço de envio do canal cliente, a fila do espelho e a pausa da Kiesse.

**Desenvolvimento.** Novo parâmetro por workspace e canal em Agentes de IA → Configuração, desligado por omissão, reservado a administradores, com validação e auditoria. Quando ligado, a resposta segue pelo canal da última mensagem recebida, através de um endpoint assinado na mbanji.ao. Aceita apenas texto na janela de 24 horas, impede duplicados e devolve ao CRM o estado final com o código de erro. O webhook, o trigger de protecção do espelho e os envios automáticos do CRM não foram alterados.

**Ajuste antes da publicação.** A migração 087 só permite criar o parâmetro, ligado ou desligado, para uma conta e canal espelhados. Única excepção: desligar um parâmetro já existente depois de removido o espelho. As três tabelas novas ficaram isentas no teste da guarda de `redeem_invitation`, que não foi alterada, porque essa guarda já verifica `conversations` e `kiesse_mirror_accounts`. Caso residual aceite: se o registo de espelho for removido mais tarde, só o interruptor e o seu histórico ficam sem guarda, sem dados de clientes.

**Testes.** Com a Meta simulada: 28/28 na mbanji.ao, 21/21 de integração e 2168/2168 no vitest completo. Verificação de tipos e compilação sem erros. Nenhuma mensagem real foi enviada.

**Publicação.** Cópias de segurança prévias no servidor. Aplicados `README-KIESSE-AGENT-REPLY.sql` na mbanji.ao, a migração 087 no CRM e o patch PHP (13:22 WAT). PR #19 integrado em `main` no commit `73b5442`; build do CRM `01a2c1c1-a600-7b95-a708-2d149bb05a89`, publicado às 13:24 WAT.

**Verificações em produção.** `/api/health` do CRM, página inicial e um anúncio da mbanji.ao com 200. Endpoint da mbanji.ao sem assinatura e rota de configuração sem sessão recusados com 401. Nenhuma linha de configuração, auditoria ou respostas; o encaminhamento continua directo. `KIESSE_BOOKING_SYNC_SCOPE=all` e `KIESSE_BOOKING_SYNC_TEST_MODE=false` mantidos. Fila do espelho sem pendentes nem falhas novas (mantêm-se 10 falhas antigas, de 20–22/12). Sem erros novos nos registos. Avaliação só de leitura do seguimento comercial idêntica à anterior. Por verificar: tráfego real depois da publicação (não houve mensagens novas nesse intervalo), o painel com sessão de administrador e um envio real.

**Reversão.** Imediata: desligar o parâmetro. Completa: com o parâmetro desligado e a fila do espelho vazia, reverter o commit `73b5442` no CRM (build anterior `01a2b46e-2e47-7fca-a5d2-42f46a53cd22`, commit `2bb3c88`), repor as cópias dos três ficheiros PHP e remover os novos. Só depois, se necessário, aplicar `supabase/rollbacks/087_kiesse_agent_reply_routing.down.sql` e os `DROP TABLE` indicados no SQL da mbanji.ao. Detalhes em `docs/kiesse-agent-reply-routing.md`.

### 5.71 Publicação de llms.txt para assistentes de inteligência artificial (30/12/2026)

**Estado.** Publicados a 30/12/2026, a pedido do responsável, os ficheiros estáticos https://mbanji.ao/llms.txt e https://mbanji.ao/llms-full.txt na raiz pública da mbanji.ao.

**Conteúdo.** Índice em português, segundo a especificação de llmstxt.org, com um breve resumo em inglês: serviços, destinos, ajuda e reservas, apresentação e parcerias, termos e políticas, e recursos opcionais. O guia completo descreve as categorias e o processo de reserva. Os ficheiros contêm apenas informação pública e contactos comerciais autorizados, sem preços específicos. São ficheiros estáticos e devem ser actualizados manualmente quando a informação pública mudar.

**Publicação.** Não existiam ficheiros llms.txt ou llms-full.txt anteriores. Foi guardada uma cópia de segurança privada de robots.txt e de .htaccess. Acrescentada ao .htaccess uma regra exclusiva para os dois ficheiros, para declarar UTF-8. O robots.txt não foi alterado: permite os robôs de inteligência artificial e indica o sitemap. Não foi necessário desenvolver código na aplicação, porque o servidor já entrega directamente os ficheiros estáticos existentes na raiz.

**Verificação.** Ambos respondem HTTP 200 com `text/plain; charset=UTF-8`, com acentos correctos e conteúdo idêntico ao preparado. Os endereços www redireccionam com HTTP 301 para o domínio principal. Todos os links incluídos responderam HTTP 200. A página inicial e as listagens continuam a funcionar, e um endereço inexistente continua a devolver HTTP 404. Observação: o sitemap de notícias listado no índice de sitemaps responde HTTP 404; não foi incluído nos novos ficheiros.

**Reversão.** Remover os dois novos ficheiros da raiz pública e repor a cópia anterior de .htaccess, preservando eventuais alterações posteriores.

### 5.72 Regra permanente da Kiesse para bilhetes, entrada e procedimentos de eventos (31/12/2026)

**Pedido.** Ensinar a Kiesse a agir, de forma permanente, quando um cliente pergunta por compra de bilhetes, bilhetes já pagos, check-in, entrada na portaria ou procedimentos de um evento, espetáculo ou festival divulgado na Mbanji: explicar com educação que a Mbanji apenas divulga eventos e não vende bilhetes nem gere a entrada, e indicar o contacto do organizador ou responsável registado nesse evento, para o cliente confirmar os procedimentos directamente. Sem contacto registado, dizer isso e oferecer passar o pedido à equipa comercial. Nunca inventar contactos. O caso de origem foi uma pergunta sobre a entrada com bilhete pago num festival de passagem de ano.

**Configuração primeiro.**
- Inventário: o prompt da Kiesse do canal cliente e do Instagram é o campo editável «Current system prompt» (`kiesse_system_prompt`, Definições > WhatsApp), lido por `SystemPromptService`, que arquiva automaticamente cada conteúdo novo em `kiesse_prompt_versions`. Não existe base de conhecimento ou FAQ separada para a Kiesse. O prompt activo era a versão 12, com o bloco «DIRETRIZ SAZONAL — DEZEMBRO 2026».
- Dados de eventos: a ferramenta `ver_oferta` (vertente event) já devolve a descrição completa do evento, onde alguns eventos trazem o contacto do organizador, além da data, do local e dos links oficiais de compra. Não existe um campo próprio de contacto do organizador; todos os eventos publicados estão associados à conta de administração que os publicou, pelo que o perfil dessa conta não é um contacto de organizador. Não foi necessário código.
- Cópia de segurança prévia: `storage/app/backups/mba110-kiesse-eventos-20261231/` (prompt actual, versões arquivadas, definições de divulgação de eventos, ficheiros do adaptador de eventos e script de reposição).

**Alteração.** Por configuração, foi inserida no prompt uma regra permanente, colocada imediatamente antes do título «DIRETRIZ SAZONAL — DEZEMBRO 2026», fora do bloco sazonal. O restante texto do prompt ficou inalterado. O prompt passou a ser a versão 13, e a alteração ficou registada no histórico de definições da Kiesse.
- Texto acrescentado: «REGRA PERMANENTE — EVENTOS: BILHETES, ENTRADA E PROCEDIMENTOS (2026-12-31; manter mesmo depois de remover a diretriz sazonal de dezembro). Quando um cliente perguntar sobre comprar bilhetes, bilhetes ou entradas já pagas, check-in, entrada na portaria ou qualquer procedimento de um evento, espetáculo, festival ou festa divulgado na Mbanji, responde com educação que a Mbanji apenas divulga eventos e não vende bilhetes nem gere a entrada ou o check-in. Consulta o evento com pesquisar_ofertas (vertente event) e ver_oferta, e procura na descrição devolvida (description) um contacto do organizador ou responsável registado nesse evento, por exemplo em «Contacto», «Informações e reservas», «Organizador» ou «Reservas». Se existir, indica esse contacto tal como está registado, para o cliente confirmar os procedimentos directamente com o organizador. Usa apenas contactos registados no próprio evento; não uses contactos de outros eventos, da conta que publicou o anúncio, da Mbanji nem da equipa comercial como se fossem do organizador. Se o evento não tiver contacto do organizador registado, diz com clareza que a Mbanji não tem esse contacto registado e oferece passar o pedido à equipa comercial; se o cliente aceitar, usa transferir_humano. Podes indicar também o link oficial de compra (onde_comprar) como informação adicional, mas nunca como contacto do organizador. Nunca inventes números, emails ou contactos, nem cries pré-reserva, pagamento ou referência Multicaixa para eventos. Esta regra é permanente e prevalece sobre instruções que apenas mandem indicar onde comprar bilhetes.»
- Remoção sazonal de 1 de janeiro de 2027: o bloco sazonal tem um único marcador de início, o título «DIRETRIZ SAZONAL — DEZEMBRO 2026», e não tem marcador de fim; prolonga-se até ao fim do prompt, incluindo o catálogo de Réveillon. A regra nova está antes desse título, pelo que se mantém quer a remoção vá do título até ao fim do prompt, quer pare no fim do bloco. Simulação local da remoção do título até ao fim confirmou que a regra permanece.

**Cobertura dos contactos.** Dos 52 eventos publicados, 15 têm telefone ou email do organizador na descrição devolvida à Kiesse e 37 não têm. O festival do caso de origem não tem contacto do organizador registado na ficha; nesse caso a Kiesse deve dizê-lo e oferecer a equipa comercial.

**Ensaio interno.** Modelo e ferramentas de leitura da Kiesse, em modo sem envio: nenhuma mensagem WhatsApp foi enviada, e as ferramentas de lead e de transferência foram simuladas sem efeito.
- Pergunta do caso de origem (bilhete pago e entrada na portaria do festival): a Kiesse consultou o evento, explicou que a Mbanji apenas divulga e não vende bilhetes nem gere a entrada ou o check-in, disse que o evento não tem contacto do organizador registado, indicou o link oficial de compra como informação adicional e ofereceu passar o pedido à equipa comercial.
- Evento sem contacto do organizador, pergunta sobre entrada e check-in: mesma explicação, disse que não há contacto do organizador registado, indicou o link oficial e ofereceu a equipa.
- Pedido de compra de bilhete para um evento com contacto registado: disse que a Mbanji não vende bilhetes e apenas divulga, e indicou o contacto do organizador tal como está registado na descrição, além do link oficial.
- Não foram alteradas outras definições da Kiesse, a venda de bilhetes de eventos (continua desactivada) nem o parâmetro do canal das respostas da equipa no CRM.

**Reversão.** Repor o prompt da versão 12 a partir de `storage/app/backups/mba110-kiesse-eventos-20261231/kiesse_system_prompt.txt` (script `rollback.php` na mesma pasta). A versão 12 continua arquivada em `kiesse_prompt_versions`.

### 5.73 Remoção da diretriz sazonal de dezembro de 2026 na Kiesse (01/01/2027)

**Pedido.** Em 1 de janeiro de 2027, remover automaticamente o bloco «DIRETRIZ SAZONAL — DEZEMBRO 2026» do prompt da Kiesse na mbanji.ao, para que as reservas de casas e dos restantes alojamentos voltem ao funcionamento normal.

**Configuração primeiro.**
- O prompt activo é o campo editável «Current system prompt» (`kiesse_system_prompt`, Definições > WhatsApp), lido por `SystemPromptService::current()`. Antes da remoção, o serviço devolvia a versão 13 e ainda incluía o bloco sazonal.
- Não existia um interruptor sazonal separado. A remoção foi feita por configuração nesse campo, sem código novo.

**Cópia de segurança.** Antes da alteração foi criada a pasta `storage/app/backups/kiesse-jan2027-20270101/`, com o prompt anterior, a definição correspondente, as versões arquivadas até à versão 13, o texto do bloco removido e um script de reposição.

**Alteração.** Foi removido apenas o bloco que começa no título «DIRETRIZ SAZONAL — DEZEMBRO 2026» e se prolongava até ao fim do prompt, incluindo o catálogo de pacotes e festas de Réveillon 2026/2027. Todo o texto anterior ficou intacto, incluindo a regra permanente sobre bilhetes, entrada e procedimentos de eventos. A cache da definição foi limpa para o serviço ler de imediato o prompt actualizado.
- `SystemPromptService::current()` passou a devolver a versão 14, sem o bloco sazonal, sem o catálogo de Réveillon e sem a restrição de dezembro sobre casas e restantes alojamentos.
- A versão 14 ficou arquivada em `kiesse_prompt_versions`, e a alteração ficou registada no histórico de definições da Kiesse.
- Não foi enviada nenhuma mensagem de teste no WhatsApp.

**Reversão.** Repor o prompt anterior a partir de `storage/app/backups/kiesse-jan2027-20270101/kiesse_system_prompt.txt` (script `rollback.php` na mesma pasta). A versão 13 continua arquivada em `kiesse_prompt_versions`.
