import { NextResponse } from 'next/server';
import { createAdminClient } from '../../../lib/supabase/server';
import { getVerifiedUserId } from '../../../lib/supabase/verify';

export const dynamic = 'force-dynamic';

export async function GET(req) {
  const { userId, error: authErr } = await getVerifiedUserId(req);
  if (!userId) return NextResponse.json({ error: authErr || 'unauthorized' }, { status: 401 });
  const sessionId = userId;
  const supabase = createAdminClient();

  const givenRes = await supabase.from('items').select('id,status', { count: 'exact' }).eq('owner_session_id', sessionId);
  const givenItems = givenRes.data || [];
  const my_given_total = givenItems.length;
  const my_given_claimed = givenItems.filter((i) => String(i.status) === 'CLAIMED').length;
  const my_given_picked_up = givenItems.filter((i) => String(i.status) === 'PICKED_UP').length;

  let my_given_wanted = 0;
  if (givenItems.length) {
    const ids = givenItems.map((i) => i.id);
    const wantsRes = await supabase.from('wants').select('id', { count: 'exact' }).in('item_id', ids);
    my_given_wanted = wantsRes.count ?? 0;
  }

  const myClaimedIdsRes = await supabase.from('claims').select('item_id').eq('claimer_session_id', sessionId).eq('status', 'CLAIMED');
  const myClaimedIds = (myClaimedIdsRes.data || []).map((r) => r.item_id);
  let my_find_claimed = 0;
  if (myClaimedIds.length) {
    const notOwned = await supabase.from('items').select('id', { count: 'exact' }).in('id', myClaimedIds).neq('owner_session_id', sessionId).eq('status', 'CLAIMED');
    my_find_claimed = notOwned.count ?? 0;
  }

  const myAllClaimed = await supabase.from('claims').select('item_id').eq('claimer_session_id', sessionId).eq('status', 'CLAIMED');
  const myAllIds = (myAllClaimed.data || []).map((r) => r.item_id);
  let my_find_picked_up = 0;
  if (myAllIds.length) {
    const pickedMy = await supabase.from('items').select('id', { count: 'exact' }).in('id', myAllIds).eq('status', 'PICKED_UP');
    // Exclude owned (PICKED_UP owned items could be claimed via prior claim then picked up — but owner already excluded by find definition)
    const pickedMyFiltered = await supabase.from('items').select('id', { count: 'exact' }).in('id', myAllIds).eq('status', 'PICKED_UP').neq('owner_session_id', sessionId);
    my_find_picked_up = pickedMyFiltered.count ?? 0;
    // Fallback if neq filter not available — use pickedMy if needed
    if (my_find_picked_up === 0 && (pickedMy.count ?? 0) > 0) {
      // Re-evaluate via data
      const allPicked = await supabase.from('items').select('owner_session_id').in('id', myAllIds).eq('status', 'PICKED_UP');
      my_find_picked_up = (allPicked.data || []).filter((i) => i.owner_session_id !== sessionId).length;
    }
  }

  const wantsRes = await supabase.from('wants').select('id', { count: 'exact' }).eq('wanter_session_id', sessionId);
  const my_find_wanted = wantsRes.count ?? 0;

  return NextResponse.json({ my_given_total, my_given_claimed, my_given_picked_up, my_given_wanted, my_find_claimed, my_find_picked_up, my_find_wanted }, { status: 200 });
}
