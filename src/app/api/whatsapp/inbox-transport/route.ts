import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import { getMirrorHandoffChannels } from '@/lib/kiesse/handoff';
import { inboxTransportState } from '@/lib/inbox/transport-state';

// Configuration classification only: no Meta calls, credentials, sends or
// claims about the remote sender's actual health.
export async function GET() {
  try {
    const { accountId } = await requireRole('viewer');
    const admin = supabaseAdmin();
    const [scope, config] = await Promise.all([
      getMirrorHandoffChannels(admin, accountId),
      admin.from('whatsapp_config').select('status').eq('account_id', accountId).maybeSingle(),
    ]);
    if (config.error) throw new Error('transport_config_unavailable');
    return NextResponse.json(
      { state: inboxTransportState(scope, config.data) },
      { headers: { 'Cache-Control': 'private, no-store' } },
    );
  } catch (err) {
    return toErrorResponse(err);
  }
}
