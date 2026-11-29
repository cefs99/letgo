import { NextResponse } from 'next/server';
import { createAdminClient } from '../../../../../lib/supabase/server';
import { getVerifiedUserId } from '../../../../../lib/supabase/verify';

export async function POST(req, { params }) {
  const { id } = params;
  const { userId, error: authErr } = await getVerifiedUserId(req);
  if (!userId) {
    return NextResponse.json({ status: 'unauthorized', error: authErr || 'unauthorized' }, { status: 401 });
  }
  let body = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }
  // If client sent a claimer_session_id and it mismatches the verified id, treat as impersonation.
  const claimedId = body.claimer_session_id ?? body.claimerSessionId ?? null;
  if (claimedId && claimedId !== userId) {
    return NextResponse.json({ status: 'not_owner', item_id: id }, { status: 403 });
  }

  const supabase = createAdminClient();
  const ownerCheck = await supabase.from('items').select('owner_session_id').eq('id', id).maybeSingle();
  if (ownerCheck.data && ownerCheck.data.owner_session_id === userId) {
    return NextResponse.json({ status: 'not_owner', item_id: id }, { status: 403 });
  }

  const { data, error } = await supabase.rpc('claim_item', {
    p_item_id: id,
    p_claim_session_id: userId,
  });
  if (error) {
    return NextResponse.json({ status: 'error', error: error.message }, { status: 500 });
  }
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) return NextResponse.json({ status: 'error', error: 'empty rpc result' }, { status: 500 });
  const result = row.result_status ?? row.resultStatus;
  if (result === 'claimed') return NextResponse.json({ status: 'claimed', item_id: id, claim_id: row.new_claim_id }, { status: 200 });
  if (result === 'already_claimed') return NextResponse.json({ status: 'already_claimed', item_id: id }, { status: 200 });
  if (result === 'not_owner') return NextResponse.json({ status: 'not_owner', item_id: id }, { status: 403 });
  if (result === 'not_found') return NextResponse.json({ status: 'not_found', item_id: id }, { status: 404 });
  return NextResponse.json({ status: 'error', error: `unknown result: ${String(result)}` }, { status: 500 });
}
