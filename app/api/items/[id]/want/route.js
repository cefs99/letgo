import { NextResponse } from 'next/server';
import { createAdminClient } from '../../../../../lib/supabase/server';
import { getVerifiedUserId } from '../../../../../lib/supabase/verify';

export const dynamic = 'force-dynamic';

export async function POST(req, { params }) {
  const { id } = params;
  const { userId, error: authErr } = await getVerifiedUserId(req);
  if (!userId) return NextResponse.json({ status: 'unauthorized', error: authErr || 'unauthorized' }, { status: 401 });
  let body = {};
  try { body = await req.json(); } catch { body = {}; }
  const wanterId = body.wanter_session_id ?? body.wanterSessionId ?? null;
  if (wanterId && wanterId !== userId) {
    return NextResponse.json({ status: 'not_owner', item_id: id, want_count: 0 }, { status: 403 });
  }
  const supabase = createAdminClient();

  // Defense-in-depth: block owner/claimer before RPC (DB 009 also enforces).
  const itemRow = await supabase.from('items').select('status,owner_session_id').eq('id', id).maybeSingle();
  if (itemRow.data) {
    if (itemRow.data.owner_session_id === userId) {
      const cnt = await supabase.from('wants').select('id', { count: 'exact' }).eq('item_id', id);
      return NextResponse.json({ status: 'not_owner', item_id: id, want_count: cnt.count ?? 0 }, { status: 403 });
    }
    if (itemRow.data.status === 'CLAIMED') {
      const cl = await supabase.from('claims').select('claimer_session_id').eq('item_id', id).eq('status', 'CLAIMED').maybeSingle();
      if (cl.data?.claimer_session_id === userId) {
        const cnt = await supabase.from('wants').select('id', { count: 'exact' }).eq('item_id', id);
        return NextResponse.json({ status: 'is_claimer', item_id: id, want_count: cnt.count ?? 0 }, { status: 403 });
      }
    }
  }

  const { data, error } = await supabase.rpc('want_item', { p_item_id: id, p_wanter_session_id: userId });
  if (error) return NextResponse.json({ status: 'error', error: error.message }, { status: 500 });
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) return NextResponse.json({ status: 'error', error: 'empty rpc result' }, { status: 500 });
  const result = row.result_status ?? row.resultStatus;
  const count = row.current_want_count ?? 0;
  if (result === 'wanted') return NextResponse.json({ status: 'wanted', item_id: id, want_count: count }, { status: 200 });
  if (result === 'already_wanted') return NextResponse.json({ status: 'already_wanted', item_id: id, want_count: count }, { status: 200 });
  if (result === 'invalid_status') return NextResponse.json({ status: 'invalid_status', item_id: id, want_count: count }, { status: 409 });
  if (result === 'not_found') return NextResponse.json({ status: 'not_found', item_id: id, want_count: count }, { status: 404 });
  if (result === 'not_owner') return NextResponse.json({ status: 'not_owner', item_id: id, want_count: count }, { status: 403 });
  if (result === 'is_claimer') return NextResponse.json({ status: 'is_claimer', item_id: id, want_count: count }, { status: 403 });
  return NextResponse.json({ status: 'error', error: `unknown result: ${String(result)}` }, { status: 500 });
}

// Server-side want count + per-session state. Never raw claimer id — return is_my_claim instead.
export async function GET(req, { params }) {
  const { id } = params;
  const { userId, error: authErr } = await getVerifiedUserId(req);
  if (!userId) return NextResponse.json({ status: 'unauthorized', error: authErr || 'unauthorized' }, { status: 401 });
  const supabase = createAdminClient();
  const itemRes = await supabase.from('items').select('id,status,owner_session_id').eq('id', id).maybeSingle();
  if (itemRes.error || !itemRes.data) {
    return NextResponse.json({ count: 0, has_wanted: false, is_my_claim: false, is_giver: false }, { status: 200 });
  }
  const countRes = await supabase.from('wants').select('id', { count: 'exact', head: true }).eq('item_id', id);
  const count = countRes.count ?? 0;
  const hasRes = await supabase.from('wants').select('id').eq('item_id', id).eq('wanter_session_id', userId).maybeSingle();
  const hasWanted = !!hasRes.data;
  const claimRes = await supabase.from('claims').select('claimer_session_id').eq('item_id', id).eq('status', 'CLAIMED').maybeSingle();
  const isMyClaim = claimRes.data?.claimer_session_id === userId;
  const isGiver = itemRes.data.owner_session_id === userId;
  return NextResponse.json({ item_id: id, count, has_wanted: hasWanted, is_my_claim: isMyClaim, is_giver: isGiver }, { status: 200 });
}
