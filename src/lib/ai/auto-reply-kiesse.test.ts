import { describe, it, expect, vi, beforeEach } from 'vitest'

const h = vi.hoisted(() => ({
  loadAiConfig: vi.fn(),
  buildConversationContext: vi.fn(),
  generateReply: vi.fn(),
  retrieveKnowledge: vi.fn(),
  engineSendText: vi.fn(),
  loadAccountMetaCredentials: vi.fn(),
  sendTypingIndicator: vi.fn(),
  callKiesseBrain: vi.fn(),
  state: {
    wa: { phone_number_id: '1230650276808429' } as Record<string, unknown> | null,
    gate: null as Record<string, unknown> | null,
    partnerIdentity: null as Record<string, unknown> | null,
    waEqFilters: [] as Array<[string, unknown]>,
    conv: null as Record<string, unknown> | null,
    autoResponders: [] as { id: string }[],
    contact: { phone: '+244 946 229 416' } as Record<string, unknown> | null,
    claim: true as boolean,
    latestInbound: [{ message_id: 'wamid.in' }] as { message_id: string }[],
    updates: [] as { payload: Record<string, unknown>; isNull: string[] }[],
    rpcCalls: [] as { name: string; args: unknown }[],
  },
}))

vi.mock('./config', () => ({ loadAiConfig: h.loadAiConfig }))
vi.mock('./context', () => ({ buildConversationContext: h.buildConversationContext }))
vi.mock('./knowledge', () => ({ retrieveKnowledge: h.retrieveKnowledge }))
vi.mock('./generate', () => ({ generateReply: h.generateReply }))
vi.mock('./kiesse-bridge', async (orig) => ({
  ...(await orig<typeof import('./kiesse-bridge')>()),
  callKiesseBrain: h.callKiesseBrain,
}))
vi.mock('@/lib/flows/meta-send', () => ({
  engineSendText: h.engineSendText,
  loadAccountMetaCredentials: h.loadAccountMetaCredentials,
}))
vi.mock('@/lib/whatsapp/meta-api', () => ({ sendTypingIndicator: h.sendTypingIndicator }))
vi.mock('./admin-client', () => ({
  supabaseAdmin: () => ({
    from: (table: string) => {
      const rows = (): unknown =>
        table === 'automations'
          ? h.state.autoResponders
          : table === 'messages'
            ? h.state.latestInbound
            : null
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
        chain[m] = (...fnArgs: unknown[]) => {
          if (table === 'whatsapp_config' && m === 'eq') {
            h.state.waEqFilters.push([String(fnArgs[0]), fnArgs[1]])
          }
          return chain
        }
      }
      chain.maybeSingle = () => Promise.resolve({ data: single(), error: null })
      chain.then = (res: (v: unknown) => unknown) =>
        Promise.resolve({ data: rows(), error: null }).then(res)
      chain.update = (payload: Record<string, unknown>) => {
        const rec = { payload, isNull: [] as string[] }
        h.state.updates.push(rec)
        const result = Promise.resolve({ error: null })
        const filter = Object.assign(result, {
          is: (c: string) => {
            rec.isNull.push(c)
            return result
          },
        })
        return { eq: () => filter }
      }
      return chain
    },
    rpc: (name: string, args: unknown) => {
      h.state.rpcCalls.push({ name, args })
      return Promise.resolve({ data: h.state.claim, error: null })
    },
  }),
}))

import { dispatchInboundToAiReply } from './auto-reply'

const ARGS = {
  accountId: 'acct-1',
  conversationId: 'conv-1',
  contactId: 'contact-1',
  configOwnerUserId: 'user-1',
  inboundMessageId: 'wamid.in',
}

const ENV_KEYS = [
  'KIESSE_BRAIN_URL',
  'KIESSE_BRAIN_SECRET',
  'KIESSE_BRAIN_PHONE_NUMBER_IDS',
] as const

function enableBridge() {
  process.env.KIESSE_BRAIN_URL = 'https://mbanji.ao/api/kiesse/crm/reply'
  process.env.KIESSE_BRAIN_SECRET = 'x'.repeat(40)
  process.env.KIESSE_BRAIN_PHONE_NUMBER_IDS = '1230650276808429'
}

beforeEach(() => {
  vi.clearAllMocks()
  for (const k of ENV_KEYS) delete process.env[k]
  h.state.wa = { phone_number_id: '1230650276808429' }
  h.state.conv = { assigned_agent_id: null, ai_autoreply_disabled: false, ai_reply_count: 0 }
  h.state.autoResponders = []
  h.state.contact = { phone: '+244 946 229 416' }
  h.state.claim = true
  h.state.latestInbound = [{ message_id: 'wamid.in' }]
  h.state.updates = []
  h.state.rpcCalls = []
  h.buildConversationContext.mockResolvedValue([{ role: 'user', content: 'Olá' }])
  h.loadAiConfig.mockResolvedValue(null)
  h.engineSendText.mockResolvedValue({ whatsapp_message_id: 'wamid.out' })
  h.loadAccountMetaCredentials.mockResolvedValue({ phoneNumberId: 'p', accessToken: 't' })
  h.sendTypingIndicator.mockResolvedValue(undefined)
  h.callKiesseBrain.mockResolvedValue({
    replies: ['Olá! Como posso ajudar?'],
    handoff: { requested: false, reason: '', summary: '' },
    degraded: false,
  })
})

describe('dispatchInboundToAiReply — Kiesse bridge', () => {
  it('is inert when the env is not set (normal path runs, Kiesse never called)', async () => {
    await dispatchInboundToAiReply(ARGS)
    expect(h.callKiesseBrain).not.toHaveBeenCalled()
    expect(h.loadAiConfig).toHaveBeenCalled() // fell through to the normal path
  })

  it('does not take over a number that is not allowlisted', async () => {
    enableBridge()
    h.state.wa = { phone_number_id: '999' }
    await dispatchInboundToAiReply(ARGS)
    expect(h.callKiesseBrain).not.toHaveBeenCalled()
    expect(h.loadAiConfig).toHaveBeenCalled()
  })

  it('answers through Kiesse for the allowlisted number and skips the BYO provider', async () => {
    enableBridge()
    await dispatchInboundToAiReply(ARGS)
    expect(h.callKiesseBrain).toHaveBeenCalledTimes(1)
    const call = h.callKiesseBrain.mock.calls[0][0]
    expect(call.phone).toBe('+244 946 229 416')
    expect(call.wamid).toBe('wamid.in')
    expect(call.text).toBe('Olá')
    expect(h.generateReply).not.toHaveBeenCalled()
    expect(h.engineSendText).toHaveBeenCalledWith(
      expect.objectContaining({
        conversationId: 'conv-1',
        text: 'Olá! Como posso ajudar?',
        aiGenerated: true,
      }),
    )
    expect(h.sendTypingIndicator).toHaveBeenCalled()
  })

  it.each([
    ['a human is assigned', { assigned_agent_id: 'agent-1', ai_autoreply_disabled: false, ai_reply_count: 0 }],
    ['the thread was paused / handed off', { assigned_agent_id: null, ai_autoreply_disabled: true, ai_reply_count: 0 }],
    ['the reply cap is reached', { assigned_agent_id: null, ai_autoreply_disabled: false, ai_reply_count: 20 }],
  ])('stays silent (and does not call Kiesse) when %s', async (_name, conv) => {
    enableBridge()
    h.state.conv = conv
    await dispatchInboundToAiReply(ARGS)
    expect(h.callKiesseBrain).not.toHaveBeenCalled()
    expect(h.engineSendText).not.toHaveBeenCalled()
    expect(h.generateReply).not.toHaveBeenCalled()
  })

  it('stands down when an active auto-responder automation exists', async () => {
    enableBridge()
    h.state.autoResponders = [{ id: 'auto-1' }]
    await dispatchInboundToAiReply(ARGS)
    expect(h.callKiesseBrain).not.toHaveBeenCalled()
    expect(h.engineSendText).not.toHaveBeenCalled()
  })

  it('pauses the thread, stores the summary and assigns the handoff agent on handoff', async () => {
    enableBridge()
    h.loadAiConfig.mockResolvedValue({ handoffAgentId: 'agent-7' })
    h.callKiesseBrain.mockResolvedValue({
      replies: ['Vou passar a conversa a um colega.'],
      handoff: { requested: true, reason: 'pede humano', summary: 'Cliente quer falar com a equipa' },
      degraded: false,
    })
    await dispatchInboundToAiReply(ARGS)

    const pause = h.state.updates.find((u) => u.payload.ai_autoreply_disabled === true)
    expect(pause?.payload.ai_handoff_summary).toContain('Cliente quer falar com a equipa')
    const assign = h.state.updates.find((u) => u.payload.assigned_agent_id === 'agent-7')
    expect(assign?.isNull).toContain('assigned_agent_id') // never stomps an existing owner
    expect(h.engineSendText).toHaveBeenCalledWith(
      expect.objectContaining({ text: 'Vou passar a conversa a um colega.' }),
    )
  })

  it('does not send when a newer inbound arrived while Kiesse was thinking', async () => {
    enableBridge()
    h.state.latestInbound = [{ message_id: 'wamid.newer' }]
    await dispatchInboundToAiReply(ARGS)
    expect(h.callKiesseBrain).toHaveBeenCalled()
    expect(h.engineSendText).not.toHaveBeenCalled()
  })

  it('does not send when the reply slot cannot be claimed', async () => {
    enableBridge()
    h.state.claim = false
    await dispatchInboundToAiReply(ARGS)
    expect(h.state.rpcCalls[0]).toEqual({
      name: 'claim_ai_reply_slot',
      args: { conversation_id: 'conv-1', max_replies: 20 },
    })
    expect(h.engineSendText).not.toHaveBeenCalled()
  })

  it('swallows a Kiesse failure: nothing is sent and nothing throws', async () => {
    enableBridge()
    h.callKiesseBrain.mockRejectedValue(new Error('down'))
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    await expect(dispatchInboundToAiReply(ARGS)).resolves.toBeUndefined()
    expect(h.engineSendText).not.toHaveBeenCalled()
    expect(h.state.updates).toHaveLength(0)
    spy.mockRestore()
  })

  it('resolves whatsapp_config by phone_number_id and forwards phoneNumberId to KiesseBrain (050 vs 501)', async () => {
    process.env.KIESSE_BRAIN_URL = 'https://mbanji.ao/api/kiesse/crm/reply'
    process.env.KIESSE_BRAIN_SECRET = 's'.repeat(64)
    process.env.KIESSE_BRAIN_PHONE_NUMBER_IDS = '1257422020797773,1421467607726047'
    h.state.wa = { phone_number_id: '1421467607726047' }
    h.callKiesseBrain.mockResolvedValue({
      replies: [{ type: 'text', text: 'Olá parceiro 050!' }],
      handoff: { requested: false, reason: '', summary: '' },
      degraded: false,
    })
    await dispatchInboundToAiReply({
      ...ARGS,
      phoneNumberId: '1421467607726047',
      senderPhone: '+244946229416',
    })
    expect(h.state.waEqFilters).toContainEqual(['phone_number_id', '1421467607726047'])
    expect(h.callKiesseBrain).toHaveBeenCalledWith(
      expect.objectContaining({ phoneNumberId: '1421467607726047' }),
    )
    expect(h.engineSendText).toHaveBeenCalledWith(
      expect.objectContaining({ phoneNumberId: '1421467607726047' }),
    )
  })

  it('suppresses AI auto-reply when 050 pilot gate is enabled and sender is an unverified partner', async () => {
    process.env.KIESSE_BRAIN_URL = 'https://mbanji.ao/api/kiesse/crm/reply'
    process.env.KIESSE_BRAIN_SECRET = 's'.repeat(64)
    process.env.KIESSE_BRAIN_PHONE_NUMBER_IDS = '1421467607726047'
    h.state.wa = { phone_number_id: '1421467607726047' }
    h.state.gate = {
      account_id: 'acc-1',
      phone_number_id: '1421467607726047',
      enabled: true,
      require_verified_partner: true,
      pilot_allowlist: ['244946229416'],
    }
    h.state.partnerIdentity = null
    await dispatchInboundToAiReply({
      ...ARGS,
      phoneNumberId: '1421467607726047',
      senderPhone: '+244923000111',
    })
    expect(h.callKiesseBrain).not.toHaveBeenCalled()
    expect(h.engineSendText).not.toHaveBeenCalled()
  })

  it('allows verified pilot partner through 050 pilot gate to KiesseBrain', async () => {
    process.env.KIESSE_BRAIN_URL = 'https://mbanji.ao/api/kiesse/crm/reply'
    process.env.KIESSE_BRAIN_SECRET = 's'.repeat(64)
    process.env.KIESSE_BRAIN_PHONE_NUMBER_IDS = '1421467607726047'
    h.state.wa = { phone_number_id: '1421467607726047' }
    h.state.gate = {
      account_id: 'acc-1',
      phone_number_id: '1421467607726047',
      enabled: true,
      require_verified_partner: true,
      pilot_allowlist: ['244946229416'],
    }
    h.state.partnerIdentity = { id: 'pid-1', approval_status: 'active', revoked_at: null }
    h.callKiesseBrain.mockResolvedValue({
      replies: [{ type: 'text', text: 'Painel pronto.' }],
      handoff: { requested: false, reason: '', summary: '' },
      degraded: false,
    })
    await dispatchInboundToAiReply({
      ...ARGS,
      phoneNumberId: '1421467607726047',
      senderPhone: '+244946229416',
    })
    expect(h.callKiesseBrain).toHaveBeenCalledTimes(1)
    expect(h.engineSendText).toHaveBeenCalledTimes(1)
  })
})
