import { describe, it, expect, vi } from 'vitest'
import crypto from 'node:crypto'
import {
  KIESSE_DEFAULT_MAX_REPLIES,
  KIESSE_DEFAULT_TIMEOUT_MS,
  KiesseBridgeError,
  callKiesseBrain,
  digitsOnly,
  loadKiesseBridgeConfig,
  parseKiesseResponse,
  signKiesseRequest,
  type KiesseBridgeConfig,
} from './kiesse-bridge'

const ENV = {
  KIESSE_BRAIN_URL: 'https://mbanji.ao/api/kiesse/crm/reply',
  KIESSE_BRAIN_SECRET: 'test-secret-test-secret-test-secret-123',
  KIESSE_BRAIN_PHONE_NUMBER_IDS: '1230650276808429',
}

describe('loadKiesseBridgeConfig', () => {
  it('is inert (null) unless url, secret and allowlist are all set', () => {
    expect(loadKiesseBridgeConfig({})).toBeNull()
    expect(loadKiesseBridgeConfig({ ...ENV, KIESSE_BRAIN_URL: '' })).toBeNull()
    expect(loadKiesseBridgeConfig({ ...ENV, KIESSE_BRAIN_SECRET: ' ' })).toBeNull()
    expect(
      loadKiesseBridgeConfig({ ...ENV, KIESSE_BRAIN_PHONE_NUMBER_IDS: '' }),
    ).toBeNull()
    expect(
      loadKiesseBridgeConfig({ ...ENV, KIESSE_BRAIN_PHONE_NUMBER_IDS: 'abc, ' }),
    ).toBeNull()
  })

  it('rejects non-https and malformed urls', () => {
    expect(
      loadKiesseBridgeConfig({ ...ENV, KIESSE_BRAIN_URL: 'http://mbanji.ao/x' }),
    ).toBeNull()
    expect(
      loadKiesseBridgeConfig({ ...ENV, KIESSE_BRAIN_URL: 'not a url' }),
    ).toBeNull()
  })

  it('parses the allowlist and applies defaults', () => {
    const cfg = loadKiesseBridgeConfig({
      ...ENV,
      KIESSE_BRAIN_PHONE_NUMBER_IDS: ' 1230650276808429 , 999 ,x',
    })
    expect(cfg).not.toBeNull()
    expect([...cfg!.phoneNumberIds]).toEqual(['1230650276808429', '999'])
    expect(cfg!.timeoutMs).toBe(KIESSE_DEFAULT_TIMEOUT_MS)
    expect(cfg!.maxReplies).toBe(KIESSE_DEFAULT_MAX_REPLIES)
  })

  it('honours sane timeout / max replies and ignores insane ones', () => {
    const ok = loadKiesseBridgeConfig({
      ...ENV,
      KIESSE_BRAIN_TIMEOUT_MS: '30000',
      KIESSE_BRAIN_MAX_REPLIES: '5',
    })
    expect(ok!.timeoutMs).toBe(30000)
    expect(ok!.maxReplies).toBe(5)
    const bad = loadKiesseBridgeConfig({
      ...ENV,
      KIESSE_BRAIN_TIMEOUT_MS: '999999',
      KIESSE_BRAIN_MAX_REPLIES: '500',
    })
    expect(bad!.timeoutMs).toBe(KIESSE_DEFAULT_TIMEOUT_MS)
    expect(bad!.maxReplies).toBe(KIESSE_DEFAULT_MAX_REPLIES)
  })
})

describe('signKiesseRequest', () => {
  it('is hex HMAC-SHA256 of "<timestamp>.<body>"', () => {
    const expected = crypto
      .createHmac('sha256', 's3cret')
      .update('1700000000.{"a":1}')
      .digest('hex')
    expect(signKiesseRequest('s3cret', '1700000000', '{"a":1}')).toBe(expected)
  })
})

describe('digitsOnly', () => {
  it('strips everything but digits', () => {
    expect(digitsOnly('+244 946-229 416')).toBe('244946229416')
  })
})

describe('parseKiesseResponse', () => {
  it('extracts text replies and a handoff', () => {
    const r = parseKiesseResponse({
      replies: [
        { type: 'text', text: ' Olá! ' },
        { type: 'image', text: 'ignored' },
        { type: 'text', text: '   ' },
      ],
      handoff: { requested: true, reason: 'pede humano', summary: 'resumo' },
      degraded: true,
    })
    expect(r.replies).toEqual(['Olá!'])
    expect(r.handoff).toEqual({ requested: true, reason: 'pede humano', summary: 'resumo' })
    expect(r.degraded).toBe(true)
  })

  it('accepts a handoff with no text', () => {
    const r = parseKiesseResponse({ replies: [], handoff: { requested: true } })
    expect(r.replies).toEqual([])
    expect(r.handoff.requested).toBe(true)
  })

  it('throws on garbage or empty answers', () => {
    expect(() => parseKiesseResponse(null)).toThrow(KiesseBridgeError)
    expect(() => parseKiesseResponse('x')).toThrow(KiesseBridgeError)
    expect(() => parseKiesseResponse({ replies: [], handoff: { requested: false } })).toThrow(
      KiesseBridgeError,
    )
  })
})

describe('callKiesseBrain', () => {
  const config: KiesseBridgeConfig = {
    url: ENV.KIESSE_BRAIN_URL,
    secret: ENV.KIESSE_BRAIN_SECRET,
    phoneNumberIds: new Set(['1230650276808429']),
    timeoutMs: 5_000,
    maxReplies: 20,
  }
  const base = {
    config,
    phone: '+244 946 229 416',
    wamid: 'wamid.ABC',
    text: 'Olá',
    history: [{ role: 'user' as const, text: 'Olá' }],
    now: () => 1_700_000_000_000,
  }

  it('POSTs a signed JSON body with digits-only phone and the wamid', async () => {
    const fetchImpl = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      void init
      return new Response(
        JSON.stringify({
          replies: [{ type: 'text', text: 'Boa tarde' }],
          handoff: { requested: false },
        }),
        { status: 200 },
      )
    })
    const out = await callKiesseBrain({ ...base, fetchImpl: fetchImpl as unknown as typeof fetch })
    expect(out.replies).toEqual(['Boa tarde'])

    const [url, init] = fetchImpl.mock.calls[0] as [string, RequestInit]
    expect(url).toBe(config.url)
    const headers = init.headers as Record<string, string>
    expect(headers['X-Kiesse-Timestamp']).toBe('1700000000')
    expect(headers['X-Kiesse-Signature']).toBe(
      signKiesseRequest(config.secret, '1700000000', init.body as string),
    )
    expect(JSON.parse(init.body as string)).toEqual({
      phone: '244946229416',
      wamid: 'wamid.ABC',
      text: 'Olá',
      history: [{ role: 'user', text: 'Olá' }],
    })
  })

  it('wraps HTTP errors, bad JSON and network failures in KiesseBridgeError', async () => {
    await expect(
      callKiesseBrain({
        ...base,
        fetchImpl: (async () => new Response('x', { status: 503 })) as unknown as typeof fetch,
      }),
    ).rejects.toMatchObject({ name: 'KiesseBridgeError', status: 503 })

    await expect(
      callKiesseBrain({
        ...base,
        fetchImpl: (async () => new Response('not json', { status: 200 })) as unknown as typeof fetch,
      }),
    ).rejects.toBeInstanceOf(KiesseBridgeError)

    await expect(
      callKiesseBrain({
        ...base,
        fetchImpl: (async () => {
          throw new Error('boom')
        }) as unknown as typeof fetch,
      }),
    ).rejects.toBeInstanceOf(KiesseBridgeError)
  })

  it('reports a timeout distinctly', async () => {
    const err = Object.assign(new Error('t'), { name: 'TimeoutError' })
    await expect(
      callKiesseBrain({
        ...base,
        fetchImpl: (async () => {
          throw err
        }) as unknown as typeof fetch,
      }),
    ).rejects.toThrow(/timed out/)
  })

  it('caps the history it sends', async () => {
    const history = Array.from({ length: 100 }, (_, i) => ({
      role: 'user' as const,
      text: String(i),
    }))
    const fetchImpl = vi.fn(async () =>
      new Response(
        JSON.stringify({ replies: [{ type: 'text', text: 'ok' }], handoff: { requested: false } }),
      ),
    )
    await callKiesseBrain({ ...base, history, fetchImpl: fetchImpl as unknown as typeof fetch })
    const init = (fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1]
    expect(JSON.parse(init.body as string).history).toHaveLength(40)
  })
})

describe('callKiesseBrain phone_number_id forwarding', () => {
  it('forwards phone_number_id in the signed JSON body when provided', async () => {
    let capturedBody = ''
    const fakeFetch: typeof fetch = async (_url, init) => {
      capturedBody = String(init?.body ?? '')
      return new Response(
        JSON.stringify({
          replies: [{ type: 'text', text: 'Olá parceiro!' }],
          handoff: { requested: false, reason: '', summary: '' },
          degraded: false,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      )
    }
    const res = await callKiesseBrain({
      config: {
        url: 'https://mbanji.ao/api/kiesse/crm/reply',
        secret: 's'.repeat(64),
        phoneNumberIds: new Set(['1421467607726047']),
        timeoutMs: 5000,
        maxReplies: 20,
      },
      phone: '+244 946 229 416',
      wamid: 'wamid.partner.050.test',
      text: 'PAINEL',
      phoneNumberId: '1421467607726047',
      history: [{ role: 'user', text: 'PAINEL' }],
      fetchImpl: fakeFetch,
      now: () => 1_766_390_400_000,
    })
    expect(res.replies).toEqual(['Olá parceiro!'])
    expect(JSON.parse(capturedBody).phone_number_id).toBe('1421467607726047')
  })
})
