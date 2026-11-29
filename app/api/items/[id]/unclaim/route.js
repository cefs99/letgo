import { NextResponse } from 'next/server';
import { createAdminClient } from '../../../../../lib/supabase/server';
import { getVerifiedUserId } from '../../../../../lib/supabase/verify';

export async function POST(req, { params }) {
  const { id } = params;
  const { userId, error: authErr } = await getVerifiedUserId(req);
  if (!userId) return NextResponse.json({ status: 'unauthorized', error: authErr || 'unauthorized' }, { status: 401 });
  let body = {};
  try { body = await req.json(); } catch { body = {}; }
  const claimedId = body.claimer_session_id ?? body.claimerSessionId ?? null;
  if (claimedId && claimedId !== userId) {
    return NextResponse.json({ status: 'not_claimer', item_id: id }, { status: 403 });
  }
  const supabase = createAdminClient();
  const { data, error } = await supabase.rpc('unclaim_item', { p_item_id: id, p_claim_session_id: userId });
  if (error) return NextResponse.json({ status: 'error', error: error.message }, { status: 500 });
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) return NextResponse.json({ status: 'error', error: 'empty rpc result' }, { status: 500 });
  const result = row.result_status ?? row.resultStatus;
  if (result === 'unclaimed') return NextResponse.json({ status: 'unclaimed', item_id: id }, { status: 200 });
  if (result === 'not_claimer') return NextResponse.json({ status: 'not_claimer', item_id: id }, { status: 403 });
  if (result === 'invalid_transition') return NextResponse.json({ status: 'invalid_transition', item_id: id }, { status: 409 });
  if (result === 'not_found') return NextResponse.json({ status: 'not_found', item_id: id }, { status: 404 });
  return NextResponse.json({ status: 'error', error: `unknown result: ${String(result)}` }, { status: 500 });
}
