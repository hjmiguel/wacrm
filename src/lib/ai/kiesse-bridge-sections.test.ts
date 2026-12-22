import { describe, expect, it } from 'vitest'
import { parseKiesseResponse } from './kiesse-bridge'

const menu = {
  type: 'list',
  text: 'Escolha uma opção ou escreva o que pretende.',
  button: 'Ver opções',
  section: 'Prioridade',
  header: 'Kiesse Parceiros · Mbanji',
  footer: 'Mbanji · Kiesse Parceiros',
  sections: [
    { title: 'Prioridade', rows: [{ id: 'kiesse_partner_v2:menu_pendentes', title: 'Pedidos pendentes (2)', description: 'Confirmar ou recusar disponibilidade' }] },
    { title: 'Reservas', rows: [{ id: 'kiesse_partner_v2:menu_proximas', title: 'Próximas reservas' }] },
    { title: 'Anúncios', rows: [
      { id: 'kiesse_partner_v2:menu_anuncios_cal', title: 'Anúncios e calendário' },
      { id: 'kiesse_partner_v2:menu_precos', title: 'Preços e tarifas' },
    ] },
    { title: 'Conta', rows: [
      { id: 'kiesse_partner_v2:menu_receitas', title: 'Receitas' },
      { id: 'kiesse_partner_v2:menu_painel', title: 'Aceder ao painel' },
      { id: 'kiesse_partner_v2:menu_ajuda', title: 'Apoio ao parceiro' },
    ] },
  ],
  items: [
    { id: 'kiesse_partner_v2:menu_pendentes', title: 'Pedidos pendentes (2)' },
    { id: 'kiesse_partner_v2:menu_proximas', title: 'Próximas reservas' },
    { id: 'kiesse_partner_v2:menu_anuncios_cal', title: 'Anúncios e calendário' },
    { id: 'kiesse_partner_v2:menu_precos', title: 'Preços e tarifas' },
    { id: 'kiesse_partner_v2:menu_receitas', title: 'Receitas' },
    { id: 'kiesse_partner_v2:menu_painel', title: 'Aceder ao painel' },
    { id: 'kiesse_partner_v2:menu_ajuda', title: 'Apoio ao parceiro' },
  ],
}

describe('Partners menu sections through the CRM bridge', () => {
  it('keeps the 4 sections, header and footer', () => {
    const r = parseKiesseResponse({ channel: 'parceiros', replies: [menu] })
    const out = r.outbound[0]
    expect(out.type).toBe('list')
    if (out.type !== 'list') throw new Error('not a list')
    expect(out.sections?.map((s) => s.title)).toEqual(['Prioridade', 'Reservas', 'Anúncios', 'Conta'])
    expect(out.sections?.[0].rows[0].title).toBe('Pedidos pendentes (2)')
    expect(out.sections?.reduce((n, s) => n + s.rows.length, 0)).toBe(7)
    expect(out.header).toBe('Kiesse Parceiros · Mbanji')
    expect(out.footer).toBe('Mbanji · Kiesse Parceiros')
    expect(out.items).toHaveLength(7)
  })

  it('falls back to the single section when no sections are sent', () => {
    const { sections: _s, header: _h, footer: _f, ...flat } = menu
    const r = parseKiesseResponse({ channel: 'parceiros', replies: [flat] })
    const out = r.outbound[0]
    if (out.type !== 'list') throw new Error('not a list')
    expect(out.sections).toBeUndefined()
    expect(out.header).toBeUndefined()
    expect(out.section).toBe('Prioridade')
  })

  it('caps total rows at 10 and drops duplicate ids', () => {
    const many = {
      ...menu,
      sections: [
        { title: 'A', rows: Array.from({ length: 6 }, (_, i) => ({ id: 'a' + i, title: 'A' + i })) },
        { title: 'B', rows: [{ id: 'a0', title: 'dup' }, ...Array.from({ length: 6 }, (_, i) => ({ id: 'b' + i, title: 'B' + i }))] },
        { title: 'C', rows: [{ id: 'c0', title: 'C0' }] },
      ],
    }
    const r = parseKiesseResponse({ channel: 'parceiros', replies: [many] })
    const out = r.outbound[0]
    if (out.type !== 'list') throw new Error('not a list')
    expect(out.sections?.reduce((n, s) => n + s.rows.length, 0)).toBe(10)
    const ids = out.sections?.flatMap((s) => s.rows.map((x) => x.id)) ?? []
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('ignores sections outside the Partners channel', () => {
    expect(() => parseKiesseResponse({ replies: [menu] })).toThrow()
  })
})
