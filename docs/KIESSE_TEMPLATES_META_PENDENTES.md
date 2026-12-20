# Kiesse — Templates Meta Pendentes de Submissão (UTILITY, `pt_PT`)

Este documento define os templates WhatsApp Business em falta previstos no plano director (`docs/KIESSE_CRM_PLANO_E_ESTADO.md`), prontos para submissão na WABA correcta após revisão da equipa.

> **Regras obrigatórias:**
> - **Nunca** submeter nem reutilizar `host_booking_created`.
> - Submeter cada template **exclusivamente na WABA correspondente** (`Clientes 501` vs `Parceiros 050`) e actualizar `message_templates.kiesse_channel` no CRM após aprovação.
> - Payloads JSON prontos para `POST https://graph.facebook.com/v22.0/{WABA_ID}/message_templates` encontram-se em `scripts/kiesse-meta-templates-payload.json`.

| Nome do template | Canal / WABA | Categoria | Idioma | Variáveis | Finalidade |
|---|---|---|---|---|---|
| `kiesse_booking_approved_multicaixa` | Clientes (501) | UTILITY | `pt_PT` | 7 (`nome`, `booking_id`, `anuncio`, `entidade`, `referencia`, `montante`, `validade`) | Resumo de aprovação + referência Multicaixa após aprovação explícita do parceiro |
| `kiesse_booking_declined_or_expired` | Clientes (501) | UTILITY | `pt_PT` | 4 (`nome`, `booking_id`, `anuncio`, `motivo`) | Aviso de recusa ou expiração sem cobrança + oferta de alternativas |
| `kiesse_partner_approval_reminder` | Parceiros (050) | UTILITY | `pt_PT` | 4 (`booking_id`, `anuncio`, `datas`, `prazo`) | Lembrete de SLA para reservas pendentes de decisão do parceiro |
| `kiesse_partner_payment_confirmed` | Parceiros (050) | UTILITY | `pt_PT` | 4 (`booking_id`, `anuncio`, `datas`, `montante`) | Aviso de pagamento Multicaixa confirmado ao parceiro |

## Procedimento de submissão segura
1. Confirmar o `WABA_ID` de destino (WABA Clientes para os 2 primeiros, WABA Parceiros para os 2 últimos).
2. Submeter o objecto correspondente de `scripts/kiesse-meta-templates-payload.json` (removendo a chave auxiliar `kiesse_channel`) via Meta Business Manager ou Graph API.
3. Aguardar estado `APPROVED` na Meta (nunca activar automação enquanto o estado for `PENDING` ou `REJECTED`).
4. Registar/sincronizar no CRM e confirmar a etiqueta de canal `Clientes (501)` ou `Parceiros (050)` em Definições → Templates.
