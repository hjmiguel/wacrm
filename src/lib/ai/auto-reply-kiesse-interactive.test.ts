import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const h = vi.hoisted(() => ({
  loadAiConfig: vi.fn(),
  buildConversationContext: vi.fn(),
  engineSendText: vi.fn(),
  engineSendInteractiveButtons: vi.fn(),
  engineSendInteractiveList: vi.fn(),
  loadAccountMetaCredentials: vi.fn(),
  sendTypingIndicator: vi.fn(),
  callKiesseBrain: vi.fn(),
  state: {
    wa: { phone_number_id: '1421467607726047' } as Record<string, unknown> | null,
    gate: { enabled: true, require_verified_partner: true } as Record<string, unknown> | null,
    partnerIdentity: { id: 'pi-1' } as Record<string, unknown> | null,
    conv: { assigned_agent_id: null, ai_autoreply_disabled: false, ai_reply_count: 0 } as Record<string, unknown>,
    contact: { phone: '+244 900 000 000' } as Record<string, unknown>,
  },
}))

vi.mock('./config', () => ({ loadAiConfig: h.loadAiConfig }))
vi.mock('./context', () => ({ buildConversationContext: h.buildConversationContext }))
vi.mock('./knowledge', () => ({ retrieveKnowledge: vi.fn() }))
vi.mock('./generate', () => ({ generateReply: vi.fn() }))
vi.mock('./kiesse-bridge', async (orig) => ({
  ...(await orig<typeof import('./kiesse-bridge')>()),
  callKiesseBrain: h.callKiesseBrain,
}))
vi.mock('@/lib/flows/meta-send', () => ({
  engineSendText: h.engineSendText,
  engineSendInteractiveButtons: h.engineSendInteractiveButtons,
  engineSendInteractiveList: h.engineSendInteractiveList,
  loadAccountMetaCredentials: h.loadAccountMetaCredentials,
}))
vi.mock('@/lib/whatsapp/meta-api', () => ({ sendTypingIndicator: h.sendTypingIndicator }))
vi.mock('./admin-client', () => ({
  supabaseAdmin: () => ({
    from: (table: string) => {
      const rows = (): unknown =>
        table === 'automations' ? [] : table === 'messages' ? [{ message_id: 'wamid.tap' }] : null
      const single = (): unknown =>
        table === 'whatsapp_config'
          ? h.state.wa
          : table === 'conversations'
            ? h.state.conv
            : table === 'contacts'
              ? h.state.contact
              : table === 'kiesse_inbound_pilot_gates'
                ? h.state.gate
                : table === 'kiesse_partner_identities'
                  ? h.state.partnerIdentity
                  : null
      const chain: Record<string, unknown> = {}
      for (const m of ['select', 'eq', 'in', 'order', 'limit', 'is']) {
        chain[m] = () => chain
      }
      chain.maybeSingle = () => Promise.resolve({ data: single(), error: null })
      chain.then = (res: (v: unknown) => unknown) =>
        Promise.resolve({ data: rows(), error: null }).then(res)
      chain.update = () => {
        const result = Promise.resolve({ error: null })
        return { eq: () => Object.assign(result, { is: () => result }) }
      }
      return chain
    },
    rpc: () => Promise.resolve({ data: true, error: null }),
  }),
}))

import { dispatchInboundToAiReply } from './auto-reply'
import { parseKiesseResponse } from './kiesse-bridge'

const BASE = {
  accountId: 'acct-1',
  conversationId: 'conv-1',
  contactId: 'contact-1',
  configOwnerUserId: 'user-1',
  inboundMessageId: 'wamid.tap',
  phoneNumberId: '1421467607726047',
  senderPhone: '+244 900 000 000',
}

const saved: Record<string, string | undefined> = {}
beforeEach(() => {
  vi.clearAllMocks()
  for (const k of ['KIESSE_BRAIN_URL', 'KIESSE_BRAIN_SECRET', 'KIESSE_BRAIN_PHONE_NUMBER_IDS']) saved[k] = process.env[k]
  process.env.KIESSE_BRAIN_URL = 'https://mbanji.ao/api/kiesse/crm/reply'
  process.env.KIESSE_BRAIN_SECRET = 'x'.repeat(40)
  process.env.KIESSE_BRAIN_PHONE_NUMBER_IDS = '1421467607726047,1257422020797773'
  h.state.wa = { phone_number_id: '1421467607726047' }
  h.state.gate = { enabled: true, require_verified_partner: true }
  h.state.partnerIdentity = { id: 'pi-1' }
  h.buildConversationContext.mockResolvedValue([])
  h.loadAccountMetaCredentials.mockResolvedValue({ phoneNumberId: '1421467607726047', accessToken: 't' })
})
afterEach(() => {
  for (const [k, v] of Object.entries(saved)) {
    if (v === undefined) delete process.env[k]
    else process.env[k] = v
  }
})

describe('parseKiesseResponse structured replies', () => {
  const list = {
    type: 'list',
    text: 'Menu',
    button: 'Ver opções',
    section: 'Menu',
    items: [{ id: 'kiesse_partner_v2:menu_conta', title: 'Minha conta', description: 'Resumo' }],
  }
  it('keeps list replies for the Partners channel', () => {
    const r = parseKiesseResponse({ channel: 'parceiros', replies: [list] })
    expect(r.outbound).toEqual([
      {
        type: 'list',
        text: 'Menu',
        button: 'Ver opções',
        section: 'Menu',
        items: [{ id: 'kiesse_partner_v2:menu_conta', title: 'Minha conta', description: 'Resumo' }],
      },
    ])
  })
  it('keeps button replies for the Partners channel', () => {
    const r = parseKiesseResponse({
      channel: 'parceiros',
      replies: [{ type: 'buttons', text: 'Confirmar?', items: [{ id: 'a', title: 'Sim' }] }],
    })
    expect(r.outbound[0]).toEqual({ type: 'buttons', text: 'Confirmar?', items: [{ id: 'a', title: 'Sim' }] })
  })
  it('ignores interactive replies outside the Partners channel', () => {
    expect(() => parseKiesseResponse({ replies: [list] })).toThrow()
  })
  it('text replies behave as before', () => {
    const r = parseKiesseResponse({ replies: [{ type: 'text', text: 'Olá' }] })
    expect(r.replies).toEqual(['Olá'])
    expect(r.outbound).toEqual([{ type: 'text', text: 'Olá' }])
  })
})

describe('Kiesse partner taps and interactive sends', () => {
  it('forwards a list tap with its id and sends the returned list', async () => {
    h.callKiesseBrain.mockResolvedValue({
      replies: [],
      outbound: [
        {
          type: 'list',
          text: 'Menu',
          button: 'Ver opções',
          section: 'Menu',
          items: [{ id: 'kiesse_partner_v2:menu_conta', title: 'Minha conta' }],
        },
      ],
      handoff: { requested: false, reason: '', summary: '' },
      degraded: false,
    })
    await dispatchInboundToAiReply({
      ...BASE,
      interactiveReplyId: 'kiesse_partner_v2:menu_reservas',
      interactiveReplyText: 'Minhas reservas',
    })
    expect(h.callKiesseBrain).toHaveBeenCalledWith(
      expect.objectContaining({
        text: 'Minhas reservas',
        interactiveId: 'kiesse_partner_v2:menu_reservas',
        phoneNumberId: '1421467607726047',
      }),
    )
    expect(h.engineSendInteractiveList).toHaveBeenCalledWith(
      expect.objectContaining({
        buttonLabel: 'Ver opções',
        phoneNumberId: '1421467607726047',
        sections: [{ title: 'Menu', rows: [{ id: 'kiesse_partner_v2:menu_conta', title: 'Minha conta' }] }],
      }),
    )
    expect(h.engineSendText).not.toHaveBeenCalled()
  })

  it('forwards a template button tap as plain text without interactive id', async () => {
    h.callKiesseBrain.mockResolvedValue({
      replies: ['ok'],
      outbound: [{ type: 'text', text: 'ok' }],
      handoff: { requested: false, reason: '', summary: '' },
      degraded: false,
    })
    await dispatchInboundToAiReply({ ...BASE, templateButtonTap: true, interactiveReplyText: 'Confirmar' })
    const call = h.callKiesseBrain.mock.calls[0][0]
    expect(call.text).toBe('Confirmar')
    expect(call.interactiveId).toBeUndefined()
    expect(h.engineSendText).toHaveBeenCalledTimes(1)
  })

  it('ignores taps on a channel without a verified-partner gate', async () => {
    h.state.gate = null
    h.state.wa = { phone_number_id: '1257422020797773' }
    await dispatchInboundToAiReply({
      ...BASE,
      phoneNumberId: '1257422020797773',
      interactiveReplyId: 'some_button',
      interactiveReplyText: 'Sim',
    })
    expect(h.callKiesseBrain).not.toHaveBeenCalled()
    expect(h.loadAiConfig).not.toHaveBeenCalled()
  })

  it('ignores taps when the partner gate is disabled', async () => {
    h.state.gate = { enabled: false, require_verified_partner: true }
    await dispatchInboundToAiReply({ ...BASE, interactiveReplyId: 'x', interactiveReplyText: 'y' })
    expect(h.callKiesseBrain).not.toHaveBeenCalled()
  })

  it('does not answer taps from a partner blocked by the pilot gate', async () => {
    h.state.gate = {
      enabled: true,
      require_verified_partner: true,
      pilot_allowlist: ['244999999999'],
    }
    await dispatchInboundToAiReply({ ...BASE, interactiveReplyId: 'x', interactiveReplyText: 'y' })
    expect(h.callKiesseBrain).not.toHaveBeenCalled()
  })
})
