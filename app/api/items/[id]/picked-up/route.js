import { NextResponse } from 'next/server';
import { createAdminClient } from '../../../../../lib/supabase/server';
import { getVerifiedUserId } from '../../../../../lib/supabase/verify';

export async function POST(req, { params }) {
  const { id } = params;
  const { userId, error: authErr } = await getVerifiedUserId(req);
  if (!userId) return NextResponse.json({ status: 'unauthorized', error: authErr || 'unauthorized' }, { status: 401 });
  let body = {};
  try { body = await req.json(); } catch { body = {}; }
  const ownerId = body.owner_session_id ?? body.ownerSessionId ?? null;
  if (ownerId && ownerId !== userId) {
    return NextResponse.json({ status: 'not_owner', item_id: id }, { status: 403 });
  }
  const supabase = createAdminClient();
  const { data, error } = await supabase.rpc('picked_up_item', { p_item_id: id, p_owner_session_id: userId });
  if (error) return NextResponse.json({ status: 'error', error: error.message }, { status: 500 });
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) return NextResponse.json({ status: 'error', error: 'empty rpc result' }, { status: 500 });
  const result = row.result_status ?? row.resultStatus;
  if (result === 'picked_up') return NextResponse.json({ status: 'picked_up', item_id: id }, { status: 200 });
  if (result === 'not_owner') return NextResponse.json({ status: 'not_owner', item_id: id }, { status: 403 });
  if (result === 'invalid_transition') return NextResponse.json({ status: 'invalid_transition', item_id: id }, { status: 409 });
  if (result === 'not_found') return NextResponse.json({ status: 'not_found', item_id: id }, { status: 404 });
  return NextResponse.json({ status: 'error', error: `unknown result: ${String(result)}` }, { status: 500 });
}
