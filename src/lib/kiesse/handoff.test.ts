import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildHandoffSignature,
  isHandoffTagName,
  normalizeTagToken,
  syncHandoffToMbanji,
} from './handoff';

describe('kiesse handoff helpers', () => {
  afterEach(() => {
    delete process.env.KIESSE_HANDOFF_SYNC_URL;
    delete process.env.KIESSE_HANDOFF_SYNC_SECRET;
  });

  it('recognizes human handoff tag variants', () => {
    expect(isHandoffTagName('human_handoff')).toBe(true);
    expect(isHandoffTagName('Atendimento Humano')).toBe(true);
    expect(isHandoffTagName('Kiesse — Atendimento humano')).toBe(true);
    expect(isHandoffTagName('pausar_ia')).toBe(true);
    expect(isHandoffTagName('vip_client')).toBe(false);
    expect(isHandoffTagName(null)).toBe(false);
    expect(normalizeTagToken('  Atenção: Humano! ')).toBe('atencao_humano');
  });

  it('skips mbanji sync when env vars are not configured', async () => {
    const result = await syncHandoffToMbanji({
      phone: '+12025550123',
      paused: true,
      conversationId: 'conv-1',
      channel: 'parceiros',
    });
    expect(result).toEqual({ synced: false, skipped: true });
  });

  it('signs and posts handoff payload with HMAC-SHA256 when configured', async () => {
    process.env.KIESSE_HANDOFF_SYNC_URL = 'https://mbanji.ao/api/kiesse/handoff';
    process.env.KIESSE_HANDOFF_SYNC_SECRET = 'test-secret-123';

    const mockFetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), { status: 200 })
    );

    const result = await syncHandoffToMbanji(
      {
        phone: '+1 202 555 0123',
        paused: true,
        reason: 'agent_replied',
        conversationId: 'conv-42',
        channel: 'clientes',
      },
      mockFetch as unknown as typeof fetch
    );

    expect(result).toEqual({ synced: true, status: 200 });
    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toBe('https://mbanji.ao/api/kiesse/handoff');
    const headers = init.headers as Record<string, string>;
    const expectedSig = buildHandoffSignature(
      'test-secret-123',
      headers['X-Kiesse-Timestamp'],
      init.body as string
    );
    expect(headers['X-Kiesse-Signature']).toBe(expectedSig);
    expect(JSON.parse(init.body as string)).toMatchObject({
      version: 1,
      phone: '12025550123',
      paused: true,
      reason: 'agent_replied',
      conversation_id: 'conv-42',
      channel: 'clientes',
    });
  });
});
