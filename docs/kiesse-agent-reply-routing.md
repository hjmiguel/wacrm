# Respostas da equipa pelo canal de origem

Desligado por omissão. Parâmetro por workspace e canal espelhado em Agentes de IA → Configuração → «Canal das respostas da equipa». Só administradores; cada alteração fica auditada.

- O canal é o da última mensagem recebida na conversa, lido de `kiesse_mirror_receipts`. Sem registo de espelho, segue o caminho directo actual.
- Só se aplica a respostas escritas no CRM. A API pública, as automações e os fluxos não mudam.
- O envio é pedido a `POST /api/kiesse/crm/agent-reply` na mbanji.ao, com o segredo e o esquema HMAC do handoff (`KIESSE_HANDOFF_SYNC_URL`, `KIESSE_HANDOFF_SYNC_SECRET`), marcador de finalidade e nonce de uso único.
- Aceita apenas texto dentro da janela de 24 horas. Modelos, multimédia, mensagens interactivas e citações são recusados com explicação.
- Idempotência por `operation_id` e bloqueio de texto repetido. Nunca há reenvio automático.
- O espelho existente transporta a mensagem e o estado final com o código de erro.

O código do lado da mbanji.ao não está neste repositório.

**Publicação (requer aprovação).**
1. Fazer cópia de segurança dos três ficheiros PHP a alterar na mbanji.ao (`Routes/api.php`, `Services/Crm/KiesseMessageMirror.php`, `Services/KiesseSalesFollowupService.php`) e confirmar que não mudaram desde a preparação do patch.
2. Aplicar na base de dados da mbanji.ao `modules/Whatsapp/README-KIESSE-AGENT-REPLY.sql`.
3. Aplicar na base de dados do CRM a migração `087_kiesse_agent_reply_routing.sql`.
4. Instalar na mbanji.ao os três ficheiros novos e aplicar o patch aos três existentes; correr `php -l` e confirmar que `POST /api/kiesse/crm/agent-reply` sem assinatura responde 401.
5. Integrar o pull request em `main` (o Hostinger publica automaticamente) e confirmar `/api/health` = 200. Não são precisas variáveis de ambiente novas.
6. Confirmar em CRM → Agentes de IA → Configuração → «Canal das respostas da equipa» que o parâmetro aparece desligado.

**Activação (requer aprovação separada).**
1. Um administrador liga «Responder pelo canal cliente…» e guarda. O CRM verifica primeiro, sem enviar mensagens, que o emissor está pronto.
2. Fazer um ensaio controlado com um número de teste autorizado: escrever ao canal cliente, responder pelo CRM e confirmar a recepção, o estado de entrega e a pausa da Kiesse.

**Reversão.**
1. Imediata: desligar o parâmetro no painel. O envio volta ao comportamento anterior.
2. Completa: desligar o parâmetro, esperar que a fila do espelho esvazie, reverter o commit no CRM, repor as cópias dos três ficheiros PHP e remover os novos. Só depois, se for preciso, correr `supabase/rollbacks/087_kiesse_agent_reply_routing.down.sql` e os `DROP TABLE` indicados no SQL da mbanji.ao. As mensagens já enviadas mantêm-se.
