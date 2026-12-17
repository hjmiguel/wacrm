# Kiesse — integração nativa com o CRM (fase 1)

Estado: implementação inicial para revisão; NÃO activar em produção até concluir os testes abaixo.

## Arquitectura
- Mbanji continua como único emissor e receptor do WhatsApp oficial. Não modificar o webhook Meta da Mbanji nem copiar as credenciais Meta para o CRM.
- CRM recebe apenas cópias de mensagens já aceites pela Mbanji, através de POST /api/kiesse/mirror. Não chama a IA, fluxos, automações ou WhatsApp.
- Conta dedicada de supervisão, sem whatsapp_config. A migração 071 impede a configuração de WhatsApp directo nessa conta. Manter a conta de teste existente separada.
- O ID original Meta (wamid) é obrigatório. O recibo único por canal e ID é inserido na mesma transacção que contacto, conversa e mensagem. Repetir um ID não altera a contagem de mensagens não lidas.
- Fase 1: somente texto, incluindo conteúdo textual renderizado de notificações; não inclui anexos, estados de entrega, respostas manuais ou histórico anterior. Mensagens de saída nativas aparecem como bot, com ai_generated a indicar se foram geradas pela IA.

## Configuração (apenas em ambiente de teste inicialmente)
Usar valores privados do ambiente de deployment, nunca colocá-los neste repositório:
- KIESSE_MIRROR_ENABLED=false (activar só após validação)
- KIESSE_MIRROR_SECRET: segredo aleatório de pelo menos 32 caracteres, exclusivo para este endpoint
- KIESSE_MIRROR_ACCOUNT_ID: UUID da conta dedicada de supervisão
- KIESSE_MIRROR_PHONE_NUMBER_ID: identificador Meta do canal nativo autorizado (não o número E.164)

Aplicar a migração 071 num Supabase isolado. Criar/seleccionar conta dedicada, verificar que não existe configuração WhatsApp directa e que não contém histórico de teste. Registar account_id e phone_number_id em kiesse_mirror_accounts via administrador service-role, inicialmente enabled=false. Não reutilizar o segredo KIESSE_BRAIN_SECRET.

## Contrato HTTP
POST /api/kiesse/mirror, corpo JSON UTF-8 de até 32 KiB.
Campos:
- phone_number_id: ID Meta configurado
- wamid: ID original da mensagem
- contact_phone: número E.164 com +, do interlocutor (não o número oficial da Kiesse)
- direction: inbound ou outbound
- text: texto não vazio, até 10000 caracteres
- created_at: UTC ISO-8601 com Z
- ai_generated: booleano, false para inbound

Headers x-kiesse-timestamp (Unix seconds, 10 dígitos, tolerância de 5 minutos) e x-kiesse-signature (hexadecimal HMAC-SHA256).
Assinar os bytes exactos de: kiesse-native-mirror-v1. + timestamp + . + corpo JSON.
O segredo e o UUID da conta não vão no payload. A resposta 200 com duplicate=true é um sucesso idempotente. 503 deve ser tentado novamente com novo timestamp e assinatura, mantendo o mesmo wamid. 401/422 indicam configuração/payload inválidos e devem ser revistos, não repetidos continuamente. 404 significa desactivado.

## Próxima fase — integração Laravel nativa (pendente)
Criar outbox persistente na Mbanji para eventos inbound já aceites e outbound com wamid devolvido pela Meta. Guardar evento na transacção nativa quando possível, enviar assincronamente por worker, aplicar retry com backoff e alertar eventos presos. Não reenviar mensagens Meta em caso de falha do CRM. Nunca encaminhar webhook bruto da Meta ao CRM. Manter o fluxo de aprovação, cobrança e e-mail independente do espelhamento.
Para parceiros, persistir a classificação e contexto de reserva no sistema nativo, não inferir o papel do contacto pelo texto. Adicionar classificação/etiqueta ao CRM numa fase própria. Respostas manuais e pausa/handoff deverão passar pela Mbanji e pelo mesmo emissor único, não pela integração directa Meta do CRM.

## Critérios de aceitação antes da publicação
- Executar npm test, typecheck, lint e build do projecto; validar migração em base de teste.
- Confirmar políticas RLS: sem escrita/leitura da tabela de recibos por anon/authenticated.
- Desactivado: 404. Assinatura inválida, timestamp vencido e canal incorrecto: rejeitar sem gravação.
- Com conta de teste isolada: repetir simultaneamente o mesmo ID inbound dez vezes, confirmar uma mensagem e incremento de não lidos de apenas um.
- Repetir ID outbound: uma mensagem; não existe nova chamada à Meta. Dois eventos únicos: dois registos.
- Entrega fora de ordem não pode substituir o último resumo por mensagem antiga.
- Tentar adicionar configuração WhatsApp directa à conta mirror: deve falhar. Verificar que a conta de teste do CRM continua funcional.
- Testar falha temporária do CRM e retry da outbox sem nova chamada de envio.
- Validar pedido de disponibilidade de alojamento/hotel/tour/experiência em ambiente de teste: parceiro notificado uma vez, cliente não pode pagar antes da aprovação, histórico correcto.
- Apenas após todos os pontos, aplicar migração e publicar a branch revista. Activar gradualmente e monitorizar duplicações e falhas. Para rollback imediato, desligar KIESSE_MIRROR_ENABLED e o registo enabled, sem alterar o webhook ou o emissor nativo. Não remover recibos durante rollback.

Dados de clientes, números oficiais, tokens e segredos são proibidos no repositório público.

## Validação realizada
A verificação local de 14 asserções de configuração, assinatura, timestamp, limite de corpo e validação do canal passou. A suíte Vitest completa, build Next.js, migração PostgreSQL e sincronização ponta-a-ponta ainda não foram executados. A branch não deve ser integrada automaticamente antes da revisão e dos testes reais.
