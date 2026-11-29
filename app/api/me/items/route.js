import { NextResponse } from 'next/server';
import { createAdminClient } from '../../../../lib/supabase/server';

export const dynamic = 'force-dynamic';

const CATEGORIES = [
  'my_given_total',
  'my_given_claimed',
  'my_given_picked_up',
  'my_given_wanted',
  'my_find_claimed',
  'my_find_picked_up',
  'my_find_wanted',
];

export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const sessionId = searchParams.get('session_id');
  const category = searchParams.get('category');
  if (!sessionId) return NextResponse.json({ error: 'missing session_id' }, { status: 400 });
  if (!category || !CATEGORIES.includes(category)) return NextResponse.json({ error: 'invalid category' }, { status: 400 });

  const supabase = createAdminClient();

  let itemsRes;
  if (category === 'my_given_total') {
    itemsRes = await supabase
      .from('items')
      .select('id,owner_session_id,image_url,created_at,approx_lat,approx_lon,status,ai_metadata,pickup_note')
      .eq('owner_session_id', sessionId)
      .order('created_at', { ascending: false });
  } else if (category === 'my_given_claimed') {
    itemsRes = await supabase
      .from('items')
      .select('id,owner_session_id,image_url,created_at,approx_lat,approx_lon,status,ai_metadata,pickup_note')
      .eq('owner_session_id', sessionId)
      .eq('status', 'CLAIMED')
      .order('created_at', { ascending: false });
  } else if (category === 'my_given_picked_up') {
    itemsRes = await supabase
      .from('items')
      .select('id,owner_session_id,image_url,created_at,approx_lat,approx_lon,status,ai_metadata,pickup_note')
      .eq('owner_session_id', sessionId)
      .eq('status', 'PICKED_UP')
      .order('created_at', { ascending: false });
  } else if (category === 'my_given_wanted') {
    // Distinct my items with >=1 Want (want count per item in response)
    const g = await supabase.from('items').select('id,owner_session_id,image_url,created_at,approx_lat,approx_lon,status,ai_metadata,pickup_note').eq('owner_session_id', sessionId);
    const wants = await supabase.from('wants').select('item_id').in('item_id', (g.data || []).map((i) => i.id));
    const withWant = new Set((wants.data || []).map((w) => w.item_id));
    const filtered = (g.data || []).filter((i) => withWant.has(i.id));
    itemsRes = { data: filtered, error: null };
  } else if (category === 'my_find_claimed') {
    // CLAIMED where I am claimer and not owned
    const claims = await supabase.from('claims').select('item_id').eq('claimer_session_id', sessionId).eq('status', 'CLAIMED');
    const ids = (claims.data || []).map((c) => c.item_id);
    if (!ids.length) itemsRes = { data: [], error: null };
    else itemsRes = await supabase.from('items').select('id,owner_session_id,image_url,created_at,approx_lat,approx_lon,status,ai_metadata,pickup_note').in('id', ids).eq('status', 'CLAIMED').neq('owner_session_id', sessionId).order('created_at', { ascending: false });
  } else if (category === 'my_find_picked_up') {
    const claims = await supabase.from('claims').select('item_id').eq('claimer_session_id', sessionId).eq('status', 'CLAIMED');
    const ids = (claims.data || []).map((c) => c.item_id);
    if (!ids.length) itemsRes = { data: [], error: null };
    else itemsRes = await supabase.from('items').select('id,owner_session_id,image_url,created_at,approx_lat,approx_lon,status,ai_metadata,pickup_note').in('id', ids).eq('status', 'PICKED_UP').neq('owner_session_id', sessionId).order('created_at', { ascending: false });
  } else if (category === 'my_find_wanted') {
    const wants = await supabase.from('wants').select('item_id').eq('wanter_session_id', sessionId);
    const ids = [...new Set((wants.data || []).map((w) => w.item_id))];
    if (!ids.length) itemsRes = { data: [], error: null };
    else itemsRes = await supabase.from('items').select('id,owner_session_id,image_url,created_at,approx_lat,approx_lon,status,ai_metadata,pickup_note').in('id', ids).neq('owner_session_id', sessionId).order('created_at', { ascending: false });
  }

  const items = itemsRes.data || [];

  // Enrich with claimer and want_count for Find-card parity
  const enriched = [];
  for (const it of items) {
    const claimRes = await supabase.from('claims').select('claimer_session_id').eq('item_id', it.id).eq('status', 'CLAIMED').maybeSingle();
    const claimer = claimRes.data?.claimer_session_id ?? null;
    const wantRes = await supabase.from('wants').select('id', { count: 'exact' }).eq('item_id', it.id);
    enriched.push({ ...it, _claimer: claimer, want_count: wantRes.count ?? 0 });
  }

  return NextResponse.json({ items: enriched }, { status: 200 });
}
