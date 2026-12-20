export interface QuoteEventRow {
  id: string;
  action: 'quote_viewed' | 'quote_expired' | 'booking_requested';
  quote_id: string;
  booking_id: number | null;
  category: 'space' | 'hotel' | 'tour' | 'event' | 'boat' | 'car';
  object_id: number;
  channel: string;
  occurred_at: string;
}

export interface KiesseFunnelMetrics {
  window_days: number;
  totals: {
    quote_viewed: number;
    booking_requested: number;
    quote_expired: number;
    unique_quotes: number;
    conversion_rate_pct: number;
  };
  by_category: Record<
    string,
    { quote_viewed: number; booking_requested: number; quote_expired: number }
  >;
  recent_events: Array<{
    id: string;
    action: QuoteEventRow['action'];
    quote_id: string;
    booking_id: number | null;
    category: QuoteEventRow['category'];
    object_id: number;
    channel: string;
    occurred_at: string;
  }>;
}

export function aggregateQuoteEvents(
  rows: readonly QuoteEventRow[],
  windowDays: number
): KiesseFunnelMetrics {
  let quoteViewed = 0;
  let bookingRequested = 0;
  let quoteExpired = 0;
  const uniqueQuotes = new Set<string>();
  const byCategory: KiesseFunnelMetrics['by_category'] = {};

  for (const row of rows) {
    uniqueQuotes.add(row.quote_id);
    if (!byCategory[row.category]) {
      byCategory[row.category] = {
        quote_viewed: 0,
        booking_requested: 0,
        quote_expired: 0,
      };
    }
    if (row.action === 'quote_viewed') {
      quoteViewed += 1;
      byCategory[row.category].quote_viewed += 1;
    } else if (row.action === 'booking_requested') {
      bookingRequested += 1;
      byCategory[row.category].booking_requested += 1;
    } else if (row.action === 'quote_expired') {
      quoteExpired += 1;
      byCategory[row.category].quote_expired += 1;
    }
  }

  const conversionRate =
    quoteViewed > 0
      ? Math.round((bookingRequested / quoteViewed) * 1000) / 10
      : 0;

  return {
    window_days: windowDays,
    totals: {
      quote_viewed: quoteViewed,
      booking_requested: bookingRequested,
      quote_expired: quoteExpired,
      unique_quotes: uniqueQuotes.size,
      conversion_rate_pct: conversionRate,
    },
    by_category: byCategory,
    recent_events: rows.slice(0, 15).map((r) => ({
      id: r.id,
      action: r.action,
      quote_id: r.quote_id,
      booking_id: r.booking_id,
      category: r.category,
      object_id: r.object_id,
      channel: r.channel,
      occurred_at: r.occurred_at,
    })),
  };
}
