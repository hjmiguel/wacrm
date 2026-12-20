# Mbanji / Kiesse CRM — Manual de Operação, Piloto, Cutover P3 e Rollback

**Sistemas:** `mbanji.ao` (fonte de verdade comercial, ProxyPay/Multicaixa, emissor WhatsApp actual) e `crm.mbanji.ao` (inbox, pipelines, automações, handoff humano, métricas `quote_event`).  
**Regra de ouro:** nunca manter dois emissores Meta activos em simultâneo para o mesmo número; nunca alterar `g_proxypay_sandbox` global nem a entidade ProxyPay `11367`.

---

## 1. Verificações de saúde (Smoke Checks)

```bash
# 1. Plataforma mbanji.ao
curl -sS -o /dev/null -w "mbanji.ao: HTTP %{http_code}\n" https://mbanji.ao/

# 2. CRM crm.mbanji.ao
curl -sS -w "\nHTTP %{http_code}\n" https://crm.mbanji.ao/api/health

# 3. Visualizador P1.V (token inexistente deve devolver 404, nunca 500)
curl -sS -o /dev/null -w "viewer-404: HTTP %{http_code}\n" https://mbanji.ao/kiesse/cotacao/token-inexistente-smoke
```

Critérios esperados:
- `mbanji.ao`: `HTTP 200`
- `crm.mbanji.ao/api/health`: `HTTP 200` com `"status":"ok"`
- `viewer-404`: `HTTP 404`
- Fila Laravel `jobs` em `mbanji.ao`: sem backlog anormal.

---

## 2. Bandeiras de activação gradual (`mbanji.ao/.env`)

| Bandeira | Omissão segura | Modo Piloto | Produção alargada |
|---|---|---|---|
| `KIESSE_MIRROR_ENABLED` | `false` | `true` | `true` |
| `KIESSE_QUOTE_VIEWER_ENABLED` | `false` | `true` (+ `PILOT_ALLOWLIST`) | `true` (allowlist alargada) |
| `KIESSE_QUOTE_EVENTS_ENABLED` | `false` | `true` | `true` |
| `KIESSE_SITE_BOOKING_WHATSAPP_ENABLED` | `false` | `true` (+ `PILOT_ALLOWLIST`) | `true` |
| `KIESSE_BOOKING_SYNC_ENABLED` | `false` | `true` (+ `PILOT_ALLOWLIST`) | `true` |
| `KIESSE_HANDOFF_SYNC_ENABLED` | `true` | `true` | `true` |

> **Nota:** no CRM (`crm.mbanji.ao`), `whatsapp_config` permanece vazio enquanto `mbanji.ao` for o único emissor Meta, e as automações de envio permanecem `is_active = false` até ao cutover P3.

---

## 3. Checklist de testes no telemóvel piloto

1. **Kiesse Clientes (501):**
   - Pesquisar alojamento/viatura/espaço → confirmar carrossel com botão CTA URL «Ver opção».
   - Tocar em «Ver opção» → confirmar abertura do visualizador só de leitura (`/kiesse/cotacao/{token}`), fotos, preço em AOA e ausência de botão de reserva/WhatsApp; verificar incremento de `quote_viewed` em CRM → Agentes → Utilização/Operação.
   - Efectuar uma reserva no site com o contacto piloto → confirmar notificação WhatsApp pós-reserva e sincronização automática do negócio no pipeline `Kiesse Clientes — Reservas`.
2. **Kiesse Parceiros (050):**
   - Consultar reserva pendente no 050 ou no painel do CRM → aprovar/recusar em ambiente piloto.
   - Confirmar actualização sincronizada do estágio nos dois pipelines sem duplicação de cartões.
3. **Atendimento humano (`human_handoff` / pausa de IA):**
   - Abrir a conversa no CRM → clicar em **«Assumir conversa»** (ou aplicar a etiqueta `human_handoff` / responder manualmente).
   - Enviar nova mensagem do telemóvel piloto → confirmar que a IA na `mbanji.ao` **não responde automaticamente** enquanto a conversa estiver pausada.
   - Clicar em **«Devolver à IA»** no CRM → enviar nova mensagem e confirmar que a IA volta a responder normalmente.
4. **Templates por WABA:**
   - Em Definições → Templates, verificar separação entre `Clientes (501)` (38 templates) e `Parceiros (050)` (`kiesse_partner_new_booking`), e o filtro na caixa de entrada e automações.

---

## 4. Cutover P3 (Transferência controlada do emissor)

Executar **um canal de cada vez**, começando pelo **050 (Parceiros)** e só após aceitação passar ao **501 (Clientes)**:
1. Congelar alterações e registar snapshot das tabelas CRM (`automations`, `conversations`, `deals`, `whatsapp_config`) e `mbanji.ao/.env`.
2. Desligar o emissor legado na `mbanji.ao` para o canal alvo e confirmar `0` envios concorrentes.
3. Configurar credenciais Meta do canal alvo no CRM (`whatsapp_config`) e validar webhook + assinatura.
4. Activar **uma automação de cada vez** no CRM (`deal_stage_changed`), começando em piloto.
5. Validar conversa controlada, entrega/leitura Meta, decisão de reserva e handoff humano.
6. Documentar GO/NO-GO em `docs/KIESSE_CRM_PLANO_E_ESTADO.md`.

---

## 5. Procedimento de Rollback (< 2 minutos)

### Rollback imediato de bandeiras na `mbanji.ao`
1. Restaurar `.env` a partir do backup mais recente (`.env.bak-YYYYMMDD-*`) ou definir para `false`:
   - `KIESSE_BOOKING_SYNC_ENABLED=false`
   - `KIESSE_QUOTE_VIEWER_ENABLED=false` (revoga imediatamente ligações do visualizador com `HTTP 410`)
   - `KIESSE_HANDOFF_SYNC_ENABLED=false`
2. Limpar cache de configuração Laravel:
   ```bash
   cd ~/domains/mbanji.ao/bc-cms && php artisan config:clear && php artisan cache:clear
   ```
3. Confirmar `https://mbanji.ao/` em `HTTP 200`.

### Rollback de código na `mbanji.ao`
- Cada ficheiro alterado possui backup `.bak-YYYYMMDD-*` no mesmo directório e o projecto `bc-cms` mantém histórico Git local (`git log -n 5`). Restaurar o ficheiro ou fazer `git checkout -- <ficheiro>`, seguido de `php artisan config:clear`.

### Rollback no CRM (`crm.mbanji.ao`)
1. Desactivar todas as automações em emergência:
   `UPDATE public.automations SET is_active = false;`
2. Reverter o último commit em `hjmiguel/wacrm` (`git revert <sha> && git push origin main`) — o deploy automático na Hostinger repõe a versão anterior em ~2 minutos.
3. Confirmar `https://crm.mbanji.ao/api/health` em `HTTP 200`.
