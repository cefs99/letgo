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
  const wanterSessionId = body.wanter_session_id ?? body.wanterSessionId ?? null;
  if (!wanterSessionId || typeof wanterSessionId !== 'string' || !wanterSessionId.trim()) {
    return NextResponse.json({ status: 'error', error: 'missing wanter_session_id' }, { status: 400 });
  }

  const supabase = createAdminClient();

  // Defense-in-depth: block owner/claimer before RPC (DB 009 also enforces).
  const itemRow = await supabase.from('items').select('status,owner_session_id').eq('id', id).maybeSingle();
  if (itemRow.data) {
    if (itemRow.data.owner_session_id === wanterSessionId) {
      const cnt = await supabase.from('wants').select('id', { count: 'exact', head: true }).eq('item_id', id);
      return NextResponse.json({ status: 'not_owner', item_id: id, want_count: cnt.count ?? 0 }, { status: 403 });
    }
    if (itemRow.data.status === 'CLAIMED') {
      const cl = await supabase.from('claims').select('claimer_session_id').eq('item_id', id).eq('status', 'CLAIMED').maybeSingle();
      if (cl.data?.claimer_session_id === wanterSessionId) {
        const cnt = await supabase.from('wants').select('id', { count: 'exact', head: true }).eq('item_id', id);
        return NextResponse.json({ status: 'is_claimer', item_id: id, want_count: cnt.count ?? 0 }, { status: 403 });
      }
    }
  }

  const { data, error } = await supabase.rpc('want_item', {
    p_item_id: id,
    p_wanter_session_id: wanterSessionId,
  });

  if (error) {
    return NextResponse.json({ status: 'error', error: error.message }, { status: 500 });
  }

  const row = Array.isArray(data) ? data[0] : data;
  if (!row) {
    return NextResponse.json({ status: 'error', error: 'empty rpc result' }, { status: 500 });
  }
  const result = row.result_status ?? row.resultStatus;
  const count = row.current_want_count ?? 0;

  if (result === 'wanted') {
    return NextResponse.json({ status: 'wanted', item_id: id, want_count: count }, { status: 200 });
  }
  if (result === 'already_wanted') {
    return NextResponse.json({ status: 'already_wanted', item_id: id, want_count: count }, { status: 200 });
  }
  if (result === 'invalid_status') {
    return NextResponse.json({ status: 'invalid_status', item_id: id, want_count: count }, { status: 409 });
  }
  if (result === 'not_found') {
    return NextResponse.json({ status: 'not_found', item_id: id, want_count: count }, { status: 404 });
  }
  if (result === 'not_owner') {
    return NextResponse.json({ status: 'not_owner', item_id: id, want_count: count }, { status: 403 });
  }
  if (result === 'is_claimer') {
    return NextResponse.json({ status: 'is_claimer', item_id: id, want_count: count }, { status: 403 });
  }
  return NextResponse.json({ status: 'error', error: `unknown result: ${String(result)}` }, { status: 500 });
}

// Server-side want count + per-session state. Never a raw client table read.
export async function GET(req, { params }) {
  const { id } = params;
  const { searchParams } = new URL(req.url);
  const wanterSessionId = searchParams.get('wanter_session_id') ?? null;

  const supabase = createAdminClient();

  const itemRes = await supabase.from('items').select('id,status,owner_session_id').eq('id', id).maybeSingle();
  if (itemRes.error || !itemRes.data) {
    return NextResponse.json({ count: 0, has_wanted: false, claimer_session_id: null }, { status: 200 });
  }

  const countRes = await supabase
    .from('wants')
    .select('id', { count: 'exact', head: true })
    .eq('item_id', id);
  const count = countRes.count ?? 0;

  let hasWanted = false;
  if (wanterSessionId) {
    const hasRes = await supabase
      .from('wants')
      .select('id')
      .eq('item_id', id)
      .eq('wanter_session_id', wanterSessionId)
      .maybeSingle();
    hasWanted = !!hasRes.data;
  }

  const claimRes = await supabase.from('claims').select('claimer_session_id').eq('item_id', id).maybeSingle();
  const claimer = claimRes.data?.claimer_session_id ?? null;

  return NextResponse.json(
    {
      item_id: id,
      status: itemRes.data.status,
      owner_session_id: itemRes.data.owner_session_id,
      count,
      has_wanted: hasWanted,
      claimer_session_id: claimer,
    },
    { status: 200 },
  );
}
