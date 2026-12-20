import { NextResponse } from 'next/server';
import { toErrorResponse } from '@/lib/auth/account';
import { requireTemplateAdmin } from '@/lib/whatsapp/template-route-helpers';
import { isValidKiesseTemplateChannel } from '@/lib/kiesse/template-scope';

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Context = { params: Promise<{ id: string }> };

/**
 * PATCH /api/whatsapp/templates/[id]/scope (admin+)
 * Local-only update of message_templates.kiesse_channel ('clientes' | 'parceiros' | 'all').
 * Never calls Meta Graph API.
 */
export async function PATCH(request: Request, context: Context) {
  try {
    const { id } = await context.params;
    if (!UUID_RE.test(id)) {
      return NextResponse.json({ error: 'Invalid template id' }, { status: 400 });
    }

    const auth = await requireTemplateAdmin();
    if (!auth.ok) return auth.response;
    const { supabase, accountId } = auth.ctx;

    const body = (await request.json().catch(() => null)) as {
      kiesse_channel?: unknown;
    } | null;

    if (!body || !isValidKiesseTemplateChannel(body.kiesse_channel)) {
      return NextResponse.json(
        { error: "kiesse_channel must be 'clientes', 'parceiros', or 'all'" },
        { status: 400 }
      );
    }

    const { data, error } = await supabase
      .from('message_templates')
      .update({ kiesse_channel: body.kiesse_channel })
      .eq('id', id)
      .eq('account_id', accountId)
      .select('id, name, kiesse_channel')
      .maybeSingle();

    if (error) {
      console.error('[templates/scope] update error:', error.message);
      return NextResponse.json({ error: 'Failed to update template channel scope' }, { status: 500 });
    }
    if (!data) {
      return NextResponse.json({ error: 'Template not found' }, { status: 404 });
    }

    return NextResponse.json({ ok: true, template: data });
  } catch (err) {
    return toErrorResponse(err);
  }
}
