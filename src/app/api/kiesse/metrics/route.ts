import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import { aggregateQuoteEvents, type QuoteEventRow } from '@/lib/kiesse/metrics';

const ALLOWED_WINDOWS = new Set([7, 30, 90]);

/**
 * GET /api/kiesse/metrics?days=30 (viewer+)
 * Account-scoped operational summary for Kiesse:
 *  - P1.V quote_event funnel (viewed, booking_requested, expired, by category)
 *  - P1 mirror health (registered channels, active human handoffs, mirrored conversations)
 *  - Template scope distribution (clientes / parceiros / all)
 */
export async function GET(request: Request) {
  try {
    const { accountId } = await requireRole('viewer');
    const url = new URL(request.url);
    const daysParam = Number(url.searchParams.get('days') ?? '30');
    const windowDays = ALLOWED_WINDOWS.has(daysParam) ? daysParam : 30;
    const sinceIso = new Date(
      Date.now() - windowDays * 24 * 60 * 60 * 1000
    ).toISOString();

    const admin = supabaseAdmin();

    const [
      quoteEventsRes,
      mirrorAccountsRes,
      handoffConvsRes,
      totalConvsRes,
      templatesRes,
    ] = await Promise.all([
      admin
        .from('kiesse_quote_events')
        .select('id, action, quote_id, booking_id, category, object_id, channel, occurred_at')
        .eq('account_id', accountId)
        .gte('occurred_at', sinceIso)
        .order('occurred_at', { ascending: false })
        .limit(500),
      admin
        .from('kiesse_mirror_accounts')
        .select('phone_number_id, enabled')
        .eq('account_id', accountId),
      admin
        .from('conversations')
        .select('id', { count: 'exact', head: true })
        .eq('account_id', accountId)
        .eq('ai_autoreply_disabled', true),
      admin
        .from('conversations')
        .select('id', { count: 'exact', head: true })
        .eq('account_id', accountId),
      admin
        .from('message_templates')
        .select('kiesse_channel')
        .eq('account_id', accountId),
    ]);

    const quoteRows = (quoteEventsRes.data ?? []) as QuoteEventRow[];
    const funnel = aggregateQuoteEvents(quoteRows, windowDays);

    const mirrorAccounts = mirrorAccountsRes.data ?? [];
    const templateCounts = { clientes: 0, parceiros: 0, all: 0 };
    for (const row of templatesRes.data ?? []) {
      const ch = row.kiesse_channel;
      if (ch === 'clientes') templateCounts.clientes += 1;
      else if (ch === 'parceiros') templateCounts.parceiros += 1;
      else templateCounts.all += 1;
    }

    return NextResponse.json({
      funnel,
      operations: {
        mirror_channels_total: mirrorAccounts.length,
        mirror_channels_enabled: mirrorAccounts.filter((a) => a.enabled).length,
        conversations_total: totalConvsRes.count ?? 0,
        active_human_handoffs: handoffConvsRes.count ?? 0,
        template_scopes: templateCounts,
      },
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
