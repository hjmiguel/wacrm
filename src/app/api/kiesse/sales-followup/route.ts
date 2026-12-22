import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit';
import { supabaseAdmin } from '@/lib/ai/admin-client';
import {
  readSalesFollowupFromMbanji,
  updateSalesFollowupOnMbanji,
  validateSalesFollowupPatch,
} from '@/lib/kiesse/sales-followup';

const HEADERS = { 'Cache-Control': 'no-store' };

async function hasClientes501Scope(accountId: string): Promise<boolean> {
  const { data, error } = await supabaseAdmin()
    .from('kiesse_mirror_accounts')
    .select('channel_label, enabled')
    .eq('account_id', accountId)
    .eq('enabled', true);

  if (error || !data) return false;
  return data.some((row) => String(row.channel_label ?? '').trim().toLowerCase() === 'clientes 501');
}

export async function GET() {
  try {
    const { accountId } = await requireRole('admin');
    if (!(await hasClientes501Scope(accountId))) {
      return NextResponse.json(
        { ok: false, error: 'channel_scope_not_found' },
        { status: 404, headers: HEADERS }
      );
    }

    const res = await readSalesFollowupFromMbanji();
    if (!res.ok) {
      return NextResponse.json(
        { ok: false, error: res.error ?? 'bridge_error' },
        { status: res.status && res.status >= 400 ? res.status : 503, headers: HEADERS }
      );
    }

    return NextResponse.json(
      { ok: true, config: res.config, stats: res.stats },
      { headers: HEADERS }
    );
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function PATCH(request: Request) {
  try {
    const origin = request.headers.get('origin');
    const requestOrigin = new URL(request.url).origin;
    if (origin && origin !== 'https://crm.mbanji.ao' && origin !== requestOrigin) {
      return NextResponse.json({ ok: false, error: 'origin_not_allowed' }, { status: 403, headers: HEADERS });
    }

    const { accountId, userId } = await requireRole('admin');
    const limit = checkRateLimit(`kiesse-sales-followup:${userId}`, RATE_LIMITS.adminAction);
    if (!limit.success) return rateLimitResponse(limit);

    if (!(await hasClientes501Scope(accountId))) {
      return NextResponse.json(
        { ok: false, error: 'channel_scope_not_found' },
        { status: 404, headers: HEADERS }
      );
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ ok: false, error: 'invalid_payload' }, { status: 400, headers: HEADERS });
    }

    const checked = validateSalesFollowupPatch(body as Record<string, unknown>);
    if (!checked.ok) {
      return NextResponse.json(
        { ok: false, error: 'validation_failed', errors: checked.errors },
        { status: 422, headers: HEADERS }
      );
    }

    const res = await updateSalesFollowupOnMbanji(checked.settings, { accountId, userId });
    if (!res.ok) {
      return NextResponse.json(
        { ok: false, error: res.error ?? 'update_failed', errors: res.errors },
        { status: res.status && res.status >= 400 ? res.status : 502, headers: HEADERS }
      );
    }

    return NextResponse.json(
      { ok: true, updated: res.updated ?? [], config: res.config, stats: res.stats },
      { headers: HEADERS }
    );
  } catch (err) {
    return toErrorResponse(err);
  }
}
