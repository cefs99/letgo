import { NextResponse } from 'next/server';
import { createAdminClient } from '../../../lib/supabase/server';

export const dynamic = 'force-dynamic';

export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const sessionId = searchParams.get('session_id');
  if (!sessionId) {
    return NextResponse.json({ error: 'missing session_id' }, { status: 400 });
  }
  const supabase = createAdminClient();

  // My Given (owner = me)
  const givenRes = await supabase.from('items').select('id,status', { count: 'exact' }).eq('owner_session_id', sessionId);
  const givenItems = givenRes.data || [];
  const my_given_total = givenItems.length;
  const my_given_claimed = givenItems.filter((i) => String(i.status) === 'CLAIMED').length;
  const my_given_picked_up = givenItems.filter((i) => String(i.status) === 'PICKED_UP').length;

  // Total wanted across all my items (sum of want count per item)
  let my_given_wanted = 0;
  if (givenItems.length) {
    const ids = givenItems.map((i) => i.id);
    const wantsRes = await supabase.from('wants').select('id', { count: 'exact' }).in('item_id', ids);
    my_given_wanted = wantsRes.count ?? 0;
  }

  // My Find (NOT given by me)
  // Total I claimed: items currently CLAIMED where I am the claimer
  const claimedRes = await supabase.from('claims').select('item_id', { count: 'exact' }).eq('claimer_session_id', sessionId).eq('status', 'CLAIMED');
  // Filter to items not owned by me (exclude own CLAIMED)
  const myFindClaimed = await supabase
    .from('items')
    .select('id', { count: 'exact' })
    .eq('status', 'CLAIMED')
    .neq('owner_session_id', sessionId);
  // But we need only those where claimer is me — join via claims item_ids
  // Safer: fetch my claimed item_ids, intersect with not-owned
  const myClaimedIdsRes = await supabase
    .from('claims')
    .select('item_id')
    .eq('claimer_session_id', sessionId)
    .eq('status', 'CLAIMED');
  const myClaimedIds = (myClaimedIdsRes.data || []).map((r) => r.item_id);
  let my_find_claimed = 0;
  if (myClaimedIds.length) {
    const notOwned = await supabase.from('items').select('id', { count: 'exact' }).in('id', myClaimedIds).neq('owner_session_id', sessionId).eq('status', 'CLAIMED');
    my_find_claimed = notOwned.count ?? 0;
  }

  // Total I picked up: items PICKED_UP where I was the claimer
  // Approx: items PICKED_UP joined with claims where claimer=me (CANCELLED not counted, but CLAIMED->PICKED_UP keeps claim as CLAIMED until picked? Actually claims status remains CLAIMED after picked_up? In 008, claims stay CLAIMED after pickup, not changed. So for picked_up items, claims still CLAIMED? Let's check picked_up function: it only updates items status, not claims. So claim remains CLAIMED. For find counts, we should count items PICKED_UP where there exists a claim with claimer=me and status=CLAIMED.
  const pickedRes = await supabase.from('items').select('id', { count: 'exact' }).eq('status', 'PICKED_UP');
  // Get all picked item ids where claimer is me
  const myAllClaimed = await supabase.from('claims').select('item_id').eq('claimer_session_id', sessionId).eq('status', 'CLAIMED');
  const myAllIds = (myAllClaimed.data || []).map((r) => r.item_id);
  let my_find_picked_up = 0;
  if (myAllIds.length) {
    const pickedMy = await supabase.from('items').select('id', { count: 'exact' }).in('id', myAllIds).eq('status', 'PICKED_UP');
    my_find_picked_up = pickedMy.count ?? 0;
  }

  // Total I wanted: Want rows where wanter = me
  const wantsRes = await supabase.from('wants').select('id', { count: 'exact' }).eq('wanter_session_id', sessionId);
  const my_find_wanted = wantsRes.count ?? 0;

  return NextResponse.json(
    {
      my_given_total,
      my_given_claimed,
      my_given_picked_up,
      my_given_wanted,
      my_find_claimed,
      my_find_picked_up,
      my_find_wanted,
    },
    { status: 200 },
  );
}
