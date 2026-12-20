import { describe, expect, it } from 'vitest'
import {
  buildAuthenticatedInboxUrl,
  buildCommercialHandoffSummary,
  buildCustomerHandoffMessage,
  formatCommercialPhoneDisplay,
  sanitizeCommercialField,
} from './commercial-handoff'

describe('commercial-handoff', () => {
  it('builds a minimized 5-field summary with authenticated CRM link for Clientes 501', () => {
    const convId = 'c3b08758-fe4c-400e-bf18-b96989795328'
    const res = buildCommercialHandoffSummary({
      channel: 'clientes',
      reason: 'Alteração de datas após aprovação',
      requestContext: 'Alojamento em Benguela para 2 hóspedes',
      bookingRef: 1000127,
      lastQuestion: 'Posso antecipar o check-in para quinta-feira?',
      conversationId: convId,
    })

    expect(res.channelLabel).toBe('Clientes 501')
    expect(res.inboxUrl).toBe(`https://crm.mbanji.ao/inbox?c=${convId}`)
    expect(res.text).toContain('Canal de origem: Clientes 501')
    expect(res.text).toContain('Motivo: Alteração de datas após aprovação')
    expect(res.text).toContain('Pedido / Contexto: Reserva #1000127 — Alojamento em Benguela para 2 hóspedes')
    expect(res.text).toContain('Última questão em aberto: Posso antecipar o check-in para quinta-feira?')
    expect(res.text).toContain(`Atendimento no CRM: https://crm.mbanji.ao/inbox?c=${convId}`)
  })

  it('builds a minimized summary for Parceiros 050 with test banner when testMode is true', () => {
    const res = buildCommercialHandoffSummary({
      channel: 'parceiros',
      reason: 'Ajuste de tarifa especial',
      requestContext: 'Tarifa de grupo no fim-de-semana',
      lastQuestion: 'Como configurar desconto para 4 noites?',
      conversationId: null,
      testMode: true,
    })

    expect(res.channelLabel).toBe('Parceiros 050')
    expect(res.inboxUrl).toBe('https://crm.mbanji.ao/inbox')
    expect(res.text).toContain('[TESTE PILOTO — DADOS SINTÉTICOS]')
    expect(res.text).toContain('Canal de origem: Parceiros 050')
  })

  it('strips OTPs, credentials, payment references, IBANs, NIF/BI, and URLs', () => {
    expect(sanitizeCommercialField('482910')).toBe('[código omitido]')
    const dirty = [
      'OTP: 849201;',
      'IBAN AO06004000001234567890123',
      'Cartão 4532 1111 2222 3333',
      'Referência Multicaixa: 987654321',
      'NIF: 5401122334',
      'https://evil.example/leak?token=abc',
    ].join(' ')
    const clean = sanitizeCommercialField(dirty, 300)
    expect(clean).not.toContain('849201')
    expect(clean).not.toContain('AO06004000001234567890123')
    expect(clean).not.toContain('4532 1111 2222 3333')
    expect(clean).not.toContain('987654321')
    expect(clean).not.toContain('5401122334')
    expect(clean).not.toContain('https://evil.example')
  })

  it('rejects non-UUID conversation IDs and unsafe base URLs in inbox links', () => {
    expect(buildAuthenticatedInboxUrl('not-a-uuid')).toBe('https://crm.mbanji.ao/inbox')
    expect(buildAuthenticatedInboxUrl('c3b08758-fe4c-400e-bf18-b96989795328', 'javascript:alert(1)'))
      .toBe('https://crm.mbanji.ao/inbox?c=c3b08758-fe4c-400e-bf18-b96989795328')
  })

  it('formats configured commercial phone and omits contact when unconfigured (no hardcoded fallback)', () => {
    expect(formatCommercialPhoneDisplay('244900000504')).toBe('+244 900 000 504')
    expect(formatCommercialPhoneDisplay('')).toBe('')
    expect(formatCommercialPhoneDisplay(null)).toBe('')

    const withPhone = buildCustomerHandoffMessage(true, '244900000504')
    expect(withPhone).toContain('+244 900 000 504')
    expect(withPhone).toContain('não precisa de repetir')

    const withoutPhone = buildCustomerHandoffMessage(true, null)
    expect(withoutPhone).toContain('não precisa de repetir')
    expect(withoutPhone).not.toContain('+244')
  })
})
