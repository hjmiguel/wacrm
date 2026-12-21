# Kiesse — sincronização comercial permanente (proposta para preview)

## Reutilização
- Mbanji permanece fonte de verdade: users / core_roles, vendor + publish, excluindo contas demonstrativas.
- Preservar KiessePartnerIdentityService, verified phones, permissões, booking sync e mirror existentes.
- Usar KiesseMessageMirror::signature e configuração kiesse_mirror.secret existente; não copiar credenciais.
- 18 parceiros reais já importados com a etiqueta Kiesse Parceiros. Associar por phone_normalized, sem reescrever telefones de contactos históricos. A tabela comercial é a autoridade para estado; etiqueta CRM não concede acesso.

## Componentes
- 083_kiesse_partner_directory.sql: registo por (account_id, mbanji_user_id), transação, revisão, RLS, função service_role.
- API POST /api/kiesse/partner-directory/sync: HMAC, janela 5 min, payload estrito e flag KIESSE_PARTNER_DIRECTORY_ENABLED=false por omissão. GET paginado para agentes autenticados do próprio tenant.
- scripts/mbanji-partner-directory-sync.php: adaptador CLI para Mbanji, leitura Laravel, validação de registos, estado persistente privado, contingência de duplicados, envios idempotentes, revogação, retry e reconciliação diária. Não é instalado automaticamente.

## Validação em ambiente isolado — não activar em produção
1. Confirmar preview CRM com Supabase de teste e dev Mbanji com MySQL e credenciais de teste independentes. Verificar que envio Meta, ProxyPay real, P3 e automações estão OFF.
2. Aplicar migração 083 em preview. Executar npm test e typecheck na branch; validar permissões SQL e inexistência de triggers de envio por INSERT em contacts.
3. Publicar branch apenas no preview. Configurar KIESSE_PARTNER_DIRECTORY_ENABLED=true **só no preview**, com a configuração HMAC de teste já existente.
4. Instalar script em pasta privada do dev Mbanji, fora do document root. Validar php -l. Usar primeiro --app=<raiz Laravel dev> --pilot-id=7 sem --apply (só conta e conflitos, sem contactos ou mensagens). Confirmar que o ID 7 corresponde ao piloto nesse ambiente.
5. Criar state path privado, distinto por URL/ambiente e escopo. Executar --app=<raiz dev> --pilot-id=7 --url=https://<crm-preview>/api/kiesse/partner-directory/sync --state=<privado>/partner-sync-pilot.json --init --apply. Remover --init dos ensaios seguintes.
6. Testar duplicado, revisão antiga, alteração de telefone, suspensão, reactivação, conflito, HMAC inválido, isolamento por conta, rollback, falha de rede/retry. Confirmar que identities e pipelines não são alterados.
7. Depois de validar piloto e aprovar a configuração final, agendar de 5 em 5 minutos no ambiente autorizado (flock externo opcional, script já tem lock). Não activar cutover P3. O modo --all requer estado separado e aprovação; se a mesma base já recebeu eventos piloto, copiar as revisões piloto confirmadas para o estado --all antes do primeiro envio (ou testar --all num preview limpo); nunca reiniciar a sequência de um ID; primeira execução --init; depois remover --init. Não apagar estado ou reinicializar revisões; fazer backup seguro. Uma perda de estado exige reconciliação manual de versões.
8. Para verdadeiro webhook imediato, integrar o mesmo contrato com uma outbox durável no momento da alteração comercial em Mbanji. Reutilizar uma única sequência de revisões; não correr dois produtores independentes. O CLI oferece reconciliação periódica, não um evento imediato.
9. Dashboard: GET paginado com synced_at e estado comercial; painel de configuração ainda não implementado. Validar contagem de source vs CRM e identificar contactos sem telefone.

## Limites
As contas comerciais não recebem login automático nem permissões através desta API. Autorização de acesso a dados privados continua exclusivamente sob as regras Mbanji. Contactos históricos mantêm nome/email manuais, tags e telefone; o registo comercial espelha os campos da fonte. O cadastro comercial não envia WhatsApp e não muda reservas, pagamentos ou automações. Não utilizar credenciais de produção no preview. Os testes locais de parser foram executados sem dependências; PHP, migração e integração ainda exigem teste no servidor isolado.
