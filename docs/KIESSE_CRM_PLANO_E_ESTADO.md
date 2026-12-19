# Kiesse — Plano director e ponto de situação da integração CRM

**Actualização:** 19/12/2026, 13:40 (WAT) · **Empresa:** Mbanji · **Âmbito:** CRM, WhatsApp, agentes IA e plataforma de reservas.

## 1. Objectivo e arquitectura de destino

O WhatsApp é o meio primário de interacção. O CRM deve concentrar conversas, agentes IA, encaminhamento, autenticação, histórico, fluxos, automações, disparos, pipelines, atendimento humano e auditoria. A plataforma Mbanji continua a ser a fonte de verdade para inventário, parceiros, reservas e pagamentos. Configurar no painel do CRM sempre que suportado; recorrer a código apenas quando faltar capacidade nativa. A configuração pertence ao espaço de trabalho da Mbanji, não isoladamente a um utilizador; respeitar permissões dos membros.

```mermaid
flowchart TD
  C["Kiesse Clientes — +244 976 098 501"] --> M["Meta · WhatsApp Business API"]
  P["Kiesse Parceiros — +244 931 795 050"] --> M
  M <--> CRM["crm.mbanji.ao · Caixa de entrada, router, IA, autenticação, fluxos e automações"]
  CRM <-->|"API operacional autenticada e eventos"| B["mbanji.ao · Fonte de verdade"]
  B --> R["Reservas · disponibilidade · parceiros"]
  B --> F["Pagamentos · propriedades · preços"]
  CRM --> H["Equipa humana · pipelines · auditoria"]
```

**Invariantes:** um único emissor por canal e tipo de evento; sem auto-resposta concorrente; sem pagamento antes da aprovação; nenhuma consulta de parceiros sem autorização e escopo da conta; não reservar anúncios próprios; não inventar referências. Moeda AOA (Kz). Preservar o atendimento existente até validar a transferência de responsabilidade.

## 2. Estado real (evidências)

A distinção entre código integrado, publicação e activação é essencial.

| Entrega | Estado em 19/12 | Evidência |
|---|---|---|
| Espelhamento nativo sem envio concorrente | Código integrado | [PR #1](https://github.com/hjmiguel/wacrm/pull/1), [documentação técnica](kiesse-native-mirror.md) |
| Perfis independentes Kiesse Clientes e Parceiros | Publicados no painel, modo teste | [PR #3](https://github.com/hjmiguel/wacrm/pull/3), commit 1e05de48 |
| Diagnóstico WhatsApp multicanal | Publicado | [PR #4](https://github.com/hjmiguel/wacrm/pull/4), a5aab904 |
| API operacional de leitura | Publicada no CRM | [PR #5](https://github.com/hjmiguel/wacrm/pull/5), 2f503b63 |
| Consultas do piloto | Publicadas | [PR #6](https://github.com/hjmiguel/wacrm/pull/6), e0953141 |
| Simulação de aprovação/recusa | Publicada e testada | [PR #7](https://github.com/hjmiguel/wacrm/pull/7), f051f7ea |
| Decisões efectivas com dupla confirmação | Publicada; aprovação e recusa reais executadas pela API de decisão com o parceiro piloto (19/12, 08:58 WAT) — ver secção 2.1 | [PR #8](https://github.com/hjmiguel/wacrm/pull/8), [58b830fb](https://github.com/hjmiguel/wacrm/commit/58b830fbbb734ba430bdadb5e55fc57d94637a75) |
| Pré-visualização segura do catálogo na Kiesse Clientes | Integrada em `main` | [PR #10](https://github.com/hjmiguel/wacrm/pull/10), `a5339e36`; isolamento de auto-respostas em [PR #11](https://github.com/hjmiguel/wacrm/pull/11), `d0dee0ed` |
| Webhook assinado de reservas e sincronização idempotente dos pipelines | Integrada em `main` | [PR #12](https://github.com/hjmiguel/wacrm/pull/12), `290505d1` (`sync_kiesse_booking` para `clientes` e `parceiros`) |
| Kiesse Clientes piloto — receptor Mbanji com idempotência persistente, painel CRM e sync de pipeline | Integrada em `main` e publicada em `crm.mbanji.ao`; activada exclusivamente para o número piloto (ver secções 2.2 e 2.3) | [PR #13](https://github.com/hjmiguel/wacrm/pull/13), merge `a1b12c77`; deploy `crm.mbanji.ao` 19/12, 13:35 WAT |
| Pipeline operacional integral CRM e envio em produção | Não concluído | Exige piloto real, reconciliação e transferência de responsabilidade |
| Template novo pedido de reserva na Meta | Submetido; último estado conhecido PENDING em 17/12 | Revalidar estado antes de usar fora da janela de conversação |

**Verificação desta actualização:** hPanel de crm.mbanji.ao indica PR #8/commit 58b830fb como Completed / Current (19/12, 08:12:26, hora exibida pelo painel). O branch main contém o endpoint `src/app/api/ai/kiesse-decisions/route.ts` e a interface `src/app/(dashboard)/agents/page.tsx`. O painel dos agentes observado indica “Perfis de teste” e “WhatsApp desactivado” para ambos. O último teste conhecido do endpoint de escrita Mbanji devolveu 503 disabled com a funcionalidade protegida por flag; não se presumiu activação nesta revisão. Não se executaram reservas, cobranças ou mensagens reais para elaborar este relatório.

### 2.1 Intervenção P0 — 19/12/2026 (WAT)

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
| Espelhamento CRM | `kiesse_crm_mirror_outbox`: 151/151 entregues, 0 falhas, 0 pendentes; as decisões não geraram eventos novos no outbox — a sincronização dos estados das reservas com o pipeline do CRM continua por validar |
| Disponibilidade | mbanji.ao HTTP 200; crm.mbanji.ao e `/api/health` HTTP 200 (`database: ok`) |

**Limites desta validação:** os comandos foram enviados directamente à API de decisão da Mbanji com o mesmo contrato assinado usado pelo CRM (não através dos botões do painel); os botões do painel do CRM não foram exercitados nesta execução. As reservas internas têm total 0 Kz, pelo que a geração única da referência Multicaixa após aprovação real com valor não foi testada. A origem exacta da aprovação da #1000086 às 08:52:34 não foi determinada pelos registos disponíveis.

### 2.2 Etapa 5 — Kiesse Clientes piloto (19/12/2026, 13:20 WAT)

- **Receptor operacional na Mbanji (`~/domains/mbanji.ao/bc-cms`):**
  - Publicado endpoint `POST /api/kiesse/crm/business/client-booking` (`CrmBusinessClientBookingController`, `CrmClientBookingService`, `config/kiesse_crm_client_booking.php`), **desactivado por omissão** (`KIESSE_CRM_CLIENT_BOOKING_ENABLED=false`, verificado em produção com `HTTP 503 {"state":"disabled"}`). Cópia de segurança de `modules/Whatsapp/Routes/api.php` guardada em `api.php.bak-20261219`.
  - Criada tabela MySQL dedicada `kiesse_crm_booking_idempotency` (chaves únicas em `idempotency_key` e `request_id`) para garantir protecção persistente contra criação duplicada de reservas, mesmo em caso de repetição de bilhete ou reinício de cache.
  - Validação: `php -l` 4/4 ficheiros sem erros; `https://mbanji.ao/` em `HTTP 200`; **13/13** testes de segurança e idempotência aprovados em processo isolado (desactivado por omissão 503, HMAC inválido 401, timestamp expirado 401, número fora do piloto 422, canal errado 422, montantes `<= 0` 422, `execute` sem `confirmed: true` 422, repetição de `request_id` em cache e BD 409, oferta em rascunho bloqueada, replay idempotente por `idempotency_key` sem duplicação, isolamento de propriedade em `payment_status` e expiração de bilhete).
- **CRM (`hjmiguel/wacrm`, PR #13 — ramo `kiesse/client-booking-pilot`, commit `30242cd5`):**
  - Extraída biblioteca testável `src/lib/kiesse/client-booking.ts` com validação estrita das acções `prepare`, `execute` e `payment_status`, sanitização sem exposição de referências antes da aprovação e sincronização idempotente automática do pipeline de clientes (`syncClientBookingPipeline` → RPC `sync_kiesse_booking` com `p_role = 'clientes'`, `p_test_mode = true`).
  - Criado painel operacional `KiesseClientBookingPanel` (`src/components/agents/kiesse-client-booking-panel.tsx`) montado em `src/app/(dashboard)/agents/page.tsx` no perfil **Kiesse Clientes** (Área de testes e Configuração), com preparação, dupla confirmação válida por 3 minutos, consulta de estado de aprovação/pagamento Multicaixa e estado do pipeline.
  - Validação completa no ramo `kiesse/client-booking-pilot`: `npx tsc --noEmit` (0 erros), ESLint (0 erros), Vitest (**186/186** ficheiros, **2079/2079** testes, incluindo a nova suite `src/lib/kiesse/client-booking.test.ts`) e `next build` (**60/60** páginas compiladas com sucesso). PR #13 mantida sem merge em `main` até aprovação explícita.
- **Multicaixa / ProxyPay — estado real do ambiente sandbox:**
  - Inspeccionada a configuração `g_proxypay_*` na Mbanji: o gateway está ligado apenas em **produção** (`g_proxypay_sandbox` desactivado e `g_proxypay_sandbox_api_key` vazio). Por segurança, **nenhuma referência ou cobrança real foi executada**. O teste de emissão de referência Multicaixa com valor positivo em sandbox fica dependente da configuração de um token de API ProxyPay Sandbox num ambiente/contexto isolado, sem alterar o gateway de produção.
- **Invariantes preservados:** canal de produção Kiesse Clientes (+244 976 098 501) intacto, zero mensagens WhatsApp enviadas pelo CRM e nenhuma reserva real ou pagamento alterado.

### 2.3 Publicação em piloto — merge da PR #13 e deploy (19/12/2026, 13:35 WAT)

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

Os pedidos assinados foram gerados no próprio servidor, lendo o segredo directamente do `.env` sem o expor.

**Nota sobre #1000085 e #1000087:** são reservas internas de teste da validação P0 (cliente distinto do piloto, sem telefone de cliente), pelo que o isolamento de propriedade do receptor as rejeita correctamente com `not_eligible`. A leitura autenticada ponta-a-ponta de `payment_status` foi confirmada com reservas existentes do cliente piloto (#1000084 e #1000045), ambas com `has_reference: false`. Numa repetição da bateria dentro do mesmo minuto, o limite `throttle:10,1` do endpoint devolveu `HTTP 429`, confirmando a limitação de pedidos.

- **Sem efeitos de escrita:** tabela `kiesse_crm_booking_idempotency` com 0 linhas; nenhuma reserva criada desde as 13:30 WAT; `bc_booking_payments` inalterada (15 linhas); fila `jobs` vazia. Nenhuma reserva `execute` foi executada, nenhuma referência Multicaixa gerada e nenhuma mensagem WhatsApp enviada.
- **Pendente:** teste de emissão de referência Multicaixa com valor positivo em sandbox (depende de token ProxyPay Sandbox isolado); exercício dos botões do painel da Kiesse Clientes com sessão de administrador; sincronização efectiva do pipeline de clientes após uma reserva real do piloto.

### Histórico antes da centralização

Em 17/12 o canal Parceiros na Mbanji passou a usar IA conversacional, identificação por telefone, autenticação por e-mail, consultas à conta, confirmação/recusa, consultas de anúncios e receitas e gestão limitada de preço/disponibilidade. Worker dedicado, allowlist privada e fila com idempotência. O canal Clientes foi preservado. São capacidades do percurso existente na Mbanji, não prova de que já foram transferidas ao CRM. Verificar funcionalidades equivalentes durante a migração, incluindo boas-vindas após autenticação e redireccionamento para WhatsApp.

### Testes já registados (histórico, não nova execução)

- 17/12: 36/36 casos determinísticos no canal legado Parceiros: router, assinatura, duplicados, allowlist, filas, autorização, decisão e bloqueio de pagamento; IA em simulação.
- CRM: 7/7 consultas operacionais e 5/5 testes de autenticação/recusa de reservas já decididas; 17 testes de simulação de decisões com transacções revertidas.
- API de escrita: 32 casos transaccionais, 9 casos de controlador, 5 de transporte simulado e 2 verificações de sintaxe; endpoint protegido e desactivado no último teste documentado.
- Estes resultados não equivalem a um ciclo de reserva real ponta a ponta. Repetir suite na versão publicada e registar evidências sanitizadas.

## 3. Plano por fases — estado e critérios de conclusão

| Fase do plano original | Estado | Falta para encerrar |
|---|---|---|
| 0 — Auditoria e estabilização | Parcial | Inventariar webhooks, filas, tokens, regras de envio, workspace, logs, indicadores base, backup/restauro testado |
| 1 — API operacional e espelho CRM | Parcial / publicado | Completar catálogo de operações, eventos persistentes/outbox, reconciliação, histórico de entrada/saída, templates e conexões |
| 2 — CRM em modo sombra e consultas | Parcial / publicado | Testar ambos os canais sem envios, comparação com legado, autenticação/expiração, menu e acesso humano |
| 3 — Piloto Parceiros (050) | Publicado; aprovação e recusa reais validadas pela API com o piloto (19/12) | Exercitar os botões no painel do CRM, validar sincronização com o pipeline do CRM e a referência Multicaixa única numa aprovação com valor |
| 4 — Migração clientes (501) | Em curso (PR #10–#13 em `main`; PR #13 publicada e activada apenas em piloto — secção 2.3) | Exercitar o painel da Kiesse Clientes com sessão de administrador, teste Multicaixa com valor positivo em sandbox, handoff e transferência controlada de emissor |
| 5 — Jornada completa e automações | Parcial | Aprovação obrigatória em website/WhatsApp para alojamentos, hotéis, tours e experiências; pagamento, cancelamento, disponibilidade, notificações e pipelines |
| 6 — Consolidação operacional | Pendente | Desactivar emissão concorrente legada, recuperar falhas, formalizar observabilidade, acesso por funções, documentação e treino |
| 7 — Expansão | Pendente | Abrir allowlist gradualmente após gates, validar carga e monitorização e aprovar operação geral |

Não atribuir percentagem arbitrária de conclusão: a transição de produção depende de gates e evidências, não do número de ficheiros publicados.

## 4. Próximas tarefas (ordem de execução)

### P0 — Segurança e piloto controlado

- [ ] Confirmar no painel a versão actual, workspace empresarial, perfis, permissões, AOA e motor IA já autorizado; gerir credenciais apenas em armazenamento seguro.
- [ ] Inventariar identificadores dos dois números, WABA, aplicações Meta, webhook, templates e proprietários dos emissores; documentar somente nomes de configuração, nunca valores secretos.
- [ ] Verificar se a sessão do piloto está activa e expira correctamente. Autenticar por link de e-mail de uso único ou código, com limites e sessão isolada por canal; após validação, enviar boas-vindas/menu uma vez e fornecer retorno à conversa WhatsApp.
- [ ] Configurar flag de escrita apenas para allowlist privada após aprovação de activação; confirmar que o backend e CRM aplicam o mesmo escopo. A IA nunca ultrapassa a autorização do servidor.
- [ ] Criar duas reservas internas controladas: confirmar uma e recusar outra, com decisão explícita em dois passos; testar ambos os botões no CRM e no WhatsApp. *(19/12: feito pela API de decisão — #1000085 aprovada e #1000087 recusada, dois passos; botões do painel do CRM ainda por exercitar.)*
- [ ] Verificar autorização, reservas de outra conta, sessão expirada, duplo clique, reenvio, conflito de decisão e indisponibilidade. Não gerar cobrança real durante ensaios.
- [ ] Confirmar registos e estados na Mbanji, CRM e auditoria; testar reversão e regressão do 501 sem interromper o legado. *(19/12: Mbanji e auditoria confirmadas; sincronização com o CRM e reversão por validar.)*

**Gate:** zero mensagens duplicadas no conjunto de teste, zero acesso cruzado, zero pagamentos antecipados, uma única transição por reserva, auditoria consistente e aprovação expressa para o próximo passo.

### P1 — Caixa de entrada, canais e operação nativa CRM

- [ ] Configurar no painel os dois canais e associação a agentes/filas próprias; confirmar histórico de mensagens recebidas, enviadas e estados Meta (enviada/entregue/lida/falha).
- [ ] Usar identificador da mensagem Meta e chave de evento negócio para desduplicar; impor unicidade persistente, transacção e outbox; sem reenvio automático após envio incerto.
- [ ] Importar e sincronizar templates aprovados; validar idioma, categoria, placeholders, janela de 24 h e fallback operacional; template pendente não pode ser tratado como aprovado.
- [ ] Completar pipelines: Clientes (novo → qualificado → pedido → aguarda parceiro → aprovado/recusado → aguarda pagamento → pago/concluído); Parceiros (novo pedido → aguarda decisão → confirmado/recusado → acompanhamento); associar referência única e estados vindos da Mbanji, não inventados pela IA.
- [ ] Criar fluxos e automações em rascunho no editor nativo: identificação, login, menu, consulta, pedido, decisão, lembrete, pagamento, atendimento humano. Validar gatilhos, condições, tags, responsáveis e interrupção da IA quando operador assume.
- [ ] Activar automações uma de cada vez após teste de sombra. Garantir que nenhuma regra repete notificação enviada por outra.
- [ ] Medir cobertura de espelho, latência, falhas, histórico faltante, filas pendentes, duplicados, atendimento humano e reconciliação. Definir alarmes e responsáveis.

**Gate:** cada evento de teste deve constar uma única vez na caixa de entrada e histórico; pode ser reprocessado sem mensagem adicional; falhas são recuperáveis e visíveis.

### P2 — Jornada Parceiros e Clientes

**Parceiros (050):** identificação → link seguro → retorno WhatsApp → boas-vindas/menu → reservas pendentes/próximas, detalhes, anúncios, disponibilidade, preços, receitas e apoio humano. Mostrar resumo legível com referência, alojamento, datas, hóspedes, total e estado; botões Confirmar / Recusar quando elegível. Operações financeiras ou alteração sensível requerem autorização explícita. Confirmar funcionalidade existente de preço/calendário antes da migração.

**Clientes (501):** identificação → pesquisa de casas/hotéis/tours/experiências → proposta → pedido de reserva → aprovação do proprietário → referência Multicaixa → pagamento → confirmação final. Se o telefone pertencer a parceiro, oferecer canal 050 ou humano; se continuar no 501, tratá-lo como cliente e impedir reservas dos próprios anúncios. Ícone/contacto WhatsApp público aponta para o 501.

- [ ] Consolidar API operacional de pesquisa, disponibilidade, criação de pedido, decisão, geração de pagamento, consulta de estado, cancelamento e sincronização de inventário. A API verifica propriedade, escopo, preço, estado e conflitos independentemente da IA.
- [ ] Aplicar aprovação obrigatória em todas as categorias e origens (site e WhatsApp), inclusive chamadas directas à API. Disponibilidade pesquisável não é confirmação final do parceiro.
- [ ] Gerar número único da reserva no pedido; enviar resumo WhatsApp com referência da reserva, datas, pessoas, total Kz e estado. Não confundir número da reserva com referência Multicaixa.
- [ ] Depois de decisão aprovada, gerar automaticamente uma única referência Multicaixa e enviar resumo + instruções por WhatsApp (referência do pagamento distinta da reserva). Recusa/expiração nunca gera cobrança e comunica alternativas.
- [ ] Enviar pedido ao parceiro via WhatsApp e e-mail; mapear a decisão para o mesmo registo. O e-mail de autenticação é complementar ao WhatsApp.
- [ ] Testar expiração, indisponibilidade simultânea, recusa, pagamento duplicado, callback financeiro, cancelamento, intervenção humana, e falha de entrega; registar resultado na Mbanji e no CRM.

### P3 — Transferência de responsabilidade por canal

- [ ] Executar teste sombra comparando saída proposta, sem enviar; verificar assinatura e deduplicação de webhook; validar segregação 050/501.
- [ ] Migrar primeiro o piloto 050: pausar emissor legado apenas para o escopo migrado, confirmar drenagem das filas, transferir titularidade para CRM e testar uma mensagem/evento de cada tipo. Não alterar 501.
- [ ] Alargar 050 por pequenos grupos, após aprovação. Só depois migrar 501, com regressão de pesquisa/pedidos/pagamentos e suporte humano.
- [ ] Consolidar filas, auditoria, logs, indicadores, alertas de credenciais a expirar, permissões, formação, runbook, backup e reconciliação. Versionar alterações da plataforma Mbanji no repositório próprio autorizado, sem segredos.
- [ ] Encerrar legado de envio apenas quando existir substituição comprovada. Preservar histórico e dados operacionais.

## 5. Matriz mínima de aceitação

| Teste | Resultado obrigatório |
|---|---|
| Mesmo webhook entregue 3 vezes / worker reiniciado | Uma entrada lógica, no máximo um envio |
| Eventos simultâneos pelos dois canais | Encaminhamento para perfil correcto, sem mistura de sessões |
| Parceiro sem autenticação / sessão expirada / conta alheia | Acesso negado; nenhum dado divulgado |
| Link confirmado duas vezes | Uma sessão válida e uma mensagem de boas-vindas, sem repetição |
| Aprovar/recusar duas vezes ou em concorrência | Uma decisão atómica, resultado idempotente e auditado |
| Cliente tenta pagar antes de aprovação ou após recusa | Bloqueado na API |
| Aprovação repetida / callback repetido | Uma referência e uma notificação; pagamento conciliado |
| Parceiro tenta reservar anúncio próprio | Recusado no servidor; alternativas permitidas |
| Operador humano assume conversa | IA e automações concorrentes suspensas nesse contexto |
| Meta indisponível, template pendente ou envio incerto | Erro visível, reconciliação e sem reenvio cego |
| Reversão de canal | Legado reactivado apenas após confirmação de que CRM parou de emitir; histórico preservado |

## 6. Reversão, segurança e governação

1. Diante de duplicados, falhas de autorização, pagamentos indevidos ou perda de mensagens, suspender imediatamente a nova emissão e as automações no escopo afectado.
2. Desactivar a funcionalidade de escrita no CRM e backend pelas flags respectivas; preservar consultas seguras se apropriado. Não apagar dados históricos, decisões ou referências financeiras.
3. Drenar/reconciliar filas e eventos incertos, validar qual emissor possui responsabilidade, restaurar legado apenas para o escopo revertido. Não reenviar sem verificação.
4. Usar versão anterior CRM comprovada (f051f7ea para regresso à simulação, se necessário) e backups específicos da Mbanji, após verificação de compatibilidade; não reverter automaticamente dados de negócio.
5. Registar incidente, timestamp, versões, eventos sanitizados e decisão de retoma; obter aprovação antes de voltar a activar.
6. Nunca versionar tokens, códigos de login, números pessoais do piloto, dados de hóspedes, chaves privadas ou referências de pagamento reais. Manter allowlists e segredos em configuração segura. Este repositório é público.

## 7. Decisão recomendada

O PR #8 está em produção, mas o CRM ainda é um ambiente de teste para os dois agentes conforme o painel observado. A próxima intervenção é validar e activar exclusivamente o piloto de decisões através dos gates P0, antes de promover o CRM a emissor do 050. Em paralelo, completar as configurações nativas e a reconciliação de eventos sem envio (P1). Manter o 501 e a operação actual até que os critérios sejam cumpridos. Actualizar este documento após cada fase com data, versão, evidências, problemas e decisão go/no-go.

**Natureza desta revisão:** apenas documentação; não altera aplicações, dados, credenciais, mensagens, webhooks ou comportamento de produção. Os resultados P0 registados na secção 2.1 referem-se à intervenção de validação descrita, executada apenas sobre reservas internas de teste.
