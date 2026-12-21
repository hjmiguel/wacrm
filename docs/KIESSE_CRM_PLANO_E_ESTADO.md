[... earlier output omitted: 776 lines, 115050 characters dropped from the start ...]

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
