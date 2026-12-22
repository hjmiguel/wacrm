import { describe, expect, it, vi } from 'vitest';
import {
  resolveSalesFollowupEndpointUrl,
  validateSalesFollowupPatch,
  readSalesFollowupFromMbanji,
  updateSalesFollowupOnMbanji,
} from './sales-followup';

describe('kiesse sales-followup bridge', () => {
  it('derives settings endpoint from KIESSE_HANDOFF_SYNC_URL', () => {
    expect(
      resolveSalesFollowupEndpointUrl({
        KIESSE_HANDOFF_SYNC_URL: 'https://mbanji.ao/api/kiesse/handoff',
      })
    ).toBe('https://mbanji.ao/api/kiesse/crm/sales-followup/settings');
  });

  it('rejects non-https explicit URLs', () => {
    expect(
      resolveSalesFollowupEndpointUrl({
        KIESSE_SALES_FOLLOWUP_SETTINGS_URL: 'http://mbanji.ao/api/kiesse/crm/sales-followup/settings',
      })
    ).toBeNull();
  });

  it('validates valid settings and normalizes values', () => {
    const res = validateSalesFollowupPatch({
      kiesse_sales_followup_enabled: true,
      kiesse_sales_followup_pilot_only: false,
      kiesse_sales_followup_pilot_allowlist: '+244 946 229 416, 244946229416',
      kiesse_sales_followup_first_delay_minutes: 5,
      kiesse_sales_followup_second_delay_hours: 24,
      kiesse_sales_followup_max_reminders: 2,
      kiesse_sales_followup_stages: ['opcoes_cotacao', 'qualificacao'],
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.settings.kiesse_sales_followup_enabled).toBe('1');
      expect(res.settings.kiesse_sales_followup_pilot_only).toBe('0');
      expect(res.settings.kiesse_sales_followup_pilot_allowlist).toBe('244946229416');
      expect(res.settings.kiesse_sales_followup_stages).toBe('opcoes_cotacao,qualificacao');
    }
  });

  it('rejects second delay <= first delay and out-of-range ints', () => {
    const res = validateSalesFollowupPatch({
      kiesse_sales_followup_first_delay_minutes: 120,
      kiesse_sales_followup_second_delay_hours: 2,
      kiesse_sales_followup_max_reminders: 5,
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.errors.kiesse_sales_followup_second_delay_hours).toBeDefined();
      expect(res.errors.kiesse_sales_followup_max_reminders).toBeDefined();
    }
  });

  it('signs HMAC headers when reading and updating on mbanji.ao', async () => {
    const mockFetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          ok: true,
          updated: ['kiesse_sales_followup_enabled'],
          config: { kiesse_sales_followup_enabled: true },
          stats: { sent_total: 2, sent_24h: 2, failed_total: 0, last_sent_at: null, recent_audit: [] },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    ) as unknown as typeof fetch;

    const env = {
      KIESSE_HANDOFF_SYNC_URL: 'https://mbanji.ao/api/kiesse/handoff',
      KIESSE_HANDOFF_SYNC_SECRET: 'test-secret-with-at-least-32-chars-1234',
    };

    const readRes = await readSalesFollowupFromMbanji(mockFetch, env);
    expect(readRes.ok).toBe(true);

    const updRes = await updateSalesFollowupOnMbanji(
      { kiesse_sales_followup_enabled: '1' },
      { accountId: 'acc-1', userId: 'usr-1' },
      mockFetch,
      env
    );
    expect(updRes.ok).toBe(true);
    expect(mockFetch).toHaveBeenCalledTimes(2);
    const [, init] = (mockFetch as unknown as ReturnType<typeof vi.fn>).mock.calls[1];
    expect((init.headers as Record<string, string>)['X-Kiesse-Signature']).toMatch(/^[a-f0-9]{64}$/);
  });
});
