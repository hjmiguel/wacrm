import { describe, expect, it } from 'vitest';
import { aggregateQuoteEvents, type QuoteEventRow } from './metrics';

describe('aggregateQuoteEvents', () => {
  it('computes totals, conversion rate, and category breakdown', () => {
    const rows: QuoteEventRow[] = [
      {
        id: '1',
        action: 'quote_viewed',
        quote_id: 'q-1',
        booking_id: null,
        category: 'hotel',
        object_id: 10,
        channel: 'whatsapp_clientes',
        occurred_at: '2026-12-20T01:00:00Z',
      },
      {
        id: '2',
        action: 'booking_requested',
        quote_id: 'q-1',
        booking_id: 500,
        category: 'hotel',
        object_id: 10,
        channel: 'whatsapp_clientes',
        occurred_at: '2026-12-20T01:05:00Z',
      },
      {
        id: '3',
        action: 'quote_viewed',
        quote_id: 'q-2',
        booking_id: null,
        category: 'car',
        object_id: 22,
        channel: 'whatsapp_clientes',
        occurred_at: '2026-12-20T01:10:00Z',
      },
      {
        id: '4',
        action: 'quote_expired',
        quote_id: 'q-2',
        booking_id: null,
        category: 'car',
        object_id: 22,
        channel: 'whatsapp_clientes',
        occurred_at: '2026-12-20T02:10:00Z',
      },
    ];

    const res = aggregateQuoteEvents(rows, 30);
    expect(res.totals).toEqual({
      quote_viewed: 2,
      booking_requested: 1,
      quote_expired: 1,
      unique_quotes: 2,
      conversion_rate_pct: 50,
    });
    expect(res.by_category.hotel).toEqual({
      quote_viewed: 1,
      booking_requested: 1,
      quote_expired: 0,
    });
    expect(res.by_category.car).toEqual({
      quote_viewed: 1,
      booking_requested: 0,
      quote_expired: 1,
    });
    expect(res.recent_events).toHaveLength(4);
  });
});
