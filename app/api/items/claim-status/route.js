import { NextResponse } from 'next/server';
import { createAdminClient } from '../../../../lib/supabase/server';
import { getVerifiedUserId } from '../../../../lib/supabase/verify';

export const dynamic = 'force-dynamic';

export async function GET(req) {
  const { userId, error: authErr } = await getVerifiedUserId(req);
  if (!userId) return NextResponse.json({ error: authErr || 'unauthorized' }, { status: 401 });
  const { searchParams } = new URL(req.url);
  const idsParam = searchParams.get('ids');
  if (!idsParam) return NextResponse.json({ map: {} }, { status: 200 });
  const ids = idsParam.split(',').map((s) => s.trim()).filter(Boolean);
  if (!ids.length) return NextResponse.json({ map: {} }, { status: 200 });

  const supabase = createAdminClient();
  const { data, error } = await supabase.from('claims').select('item_id,claimer_session_id').eq('status', 'CLAIMED').in('item_id', ids);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const map = {};
  for (const id of ids) {
    map[id] = false;
  }
  // is_my_claim map — never exposes raw claimer_session_id
  (data || []).forEach((c) => {
    map[c.item_id] = c.claimer_session_id === userId;
  });
  // Also return is_my_item (owner check) without exposing raw owner id
  const itemsRes = await supabase.from('items').select('id,owner_session_id').in('id', ids);
  const myItemMap = {};
  (itemsRes.data || []).forEach((it) => {
    myItemMap[it.id] = it.owner_session_id === userId;
  });
  return NextResponse.json({ map, my_item: myItemMap }, { status: 200 });
}
