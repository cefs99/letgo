import { NextResponse } from 'next/server';
import { createAdminClient } from '../../../../../lib/supabase/server';

export const dynamic = 'force-dynamic';

export async function POST(req, { params }) {
  const { id } = params;
  let body = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }
  const claimerSessionId = body.claimer_session_id ?? body.claimerSessionId ?? null;
  if (!claimerSessionId || typeof claimerSessionId !== 'string' || !claimerSessionId.trim()) {
    return NextResponse.json({ status: 'error', error: 'missing claimer_session_id' }, { status: 400 });
  }

  const supabase = createAdminClient();
  const { data, error } = await supabase.rpc('unclaim_item', {
    p_item_id: id,
    p_claim_session_id: claimerSessionId,
  });

  if (error) {
    return NextResponse.json({ status: 'error', error: error.message }, { status: 500 });
  }

  const row = Array.isArray(data) ? data[0] : data;
  if (!row) {
    return NextResponse.json({ status: 'error', error: 'empty rpc result' }, { status: 500 });
  }
  const result = row.result_status ?? row.resultStatus;
  if (result === 'unclaimed') {
    return NextResponse.json({ status: 'unclaimed', item_id: id }, { status: 200 });
  }
  if (result === 'not_claimer') {
    return NextResponse.json({ status: 'not_claimer', item_id: id }, { status: 403 });
  }
  if (result === 'invalid_transition') {
    return NextResponse.json({ status: 'invalid_transition', item_id: id }, { status: 409 });
  }
  if (result === 'not_found') {
    return NextResponse.json({ status: 'not_found', item_id: id }, { status: 404 });
  }
  return NextResponse.json({ status: 'error', error: `unknown result: ${String(result)}` }, { status: 500 });
}
