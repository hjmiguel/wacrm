# Kiesse — Plano director e ponto de situação da integração CRM

**Actualização:** 19/12/2026 (WAT) · **Empresa:** Mbanji · **Âmbito:** CRM, WhatsApp, agentes IA e plataforma de reservas.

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
| Decisões efectivas com dupla confirmação | Código integrado e publicação concluída; activação real não comprovada | [PR #8](https://github.com/hjmiguel/wacrm/pull/8), [58b830fb](https://github.com/hjmiguel/wacrm/commit/58b830fbbb734ba430bdadb5e55fc57d94637a75) |
| Pipeline operacional integral CRM e envio em produção | Não concluído | Exige piloto real, reconciliação e transferência de responsabilidade |
| Template novo pedido de reserva na Meta | Submetido; último estado conhecido PENDING em 17/12 | Revalidar estado antes de usar fora da janela de conversação |

**Verificação desta actualização:** hPanel de crm.mbanji.ao indica PR #8/commit 58b830fb como Completed / Current (19/12, 08:12:26, hora exibida pelo painel). O branch main contém o endpoint `src/app/api/ai/kiesse-decisions/route.ts` e a interface `src/app/(dashboard)/agents/page.tsx`. O painel dos agentes observado indica “Perfis de teste” e “WhatsApp desactivado” para ambos. O último teste conhecido do endpoint de escrita Mbanji devolveu 503 disabled com a funcionalidade protegida por flag; não se presumiu activação nesta revisão. Não se executaram reservas, cobranças ou mensagens reais para elaborar este relatório.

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
| 3 — Piloto Parceiros (050) | Publicado tecnicamente / activação por validar | Decisões reais limitadas ao piloto, confirmação explícita, auditoria, mensagens sem duplicados e pagamento depois da aprovação |
| 4 — Migração clientes (501) | Pendente | Fluxos de pesquisa, reserva, identificação de parceiro, referência via WhatsApp, handoff, canal único |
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
- [ ] Criar duas reservas internas controladas: confirmar uma e recusar outra, com decisão explícita em dois passos; testar ambos os botões no CRM e no WhatsApp.
- [ ] Verificar autorização, reservas de outra conta, sessão expirada, duplo clique, reenvio, conflito de decisão e indisponibilidade. Não gerar cobrança real durante ensaios.
- [ ] Confirmar registos e estados na Mbanji, CRM e auditoria; testar reversão e regressão do 501 sem interromper o legado.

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

**Natureza desta revisão:** apenas documentação; não altera aplicações, dados, credenciais, mensagens, webhooks ou comportamento de produção.
