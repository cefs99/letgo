import { NextResponse } from 'next/server';
import { createAdminClient } from '../../../../lib/supabase/server';
import { getVerifiedUserId } from '../../../../lib/supabase/verify';

export const dynamic = 'force-dynamic';

const CATEGORIES = ['my_given_total','my_given_claimed','my_given_picked_up','my_given_wanted','my_find_claimed','my_find_picked_up','my_find_wanted'];

export async function GET(req) {
  const { userId, error: authErr } = await getVerifiedUserId(req);
  if (!userId) return NextResponse.json({ error: authErr || 'unauthorized' }, { status: 401 });
  const sessionId = userId;
  const { searchParams } = new URL(req.url);
  const category = searchParams.get('category');
  if (!category || !CATEGORIES.includes(category)) return NextResponse.json({ error: 'invalid category' }, { status: 400 });

  const supabase = createAdminClient();
  let itemsRes;
  if (category === 'my_given_total') {
    itemsRes = await supabase.from('items').select('id,owner_session_id,image_url,created_at,approx_lat,approx_lon,status,ai_metadata').eq('owner_session_id', sessionId).order('created_at', { ascending: false });
  } else if (category === 'my_given_claimed') {
    itemsRes = await supabase.from('items').select('id,owner_session_id,image_url,created_at,approx_lat,approx_lon,status,ai_metadata').eq('owner_session_id', sessionId).eq('status', 'CLAIMED').order('created_at', { ascending: false });
  } else if (category === 'my_given_picked_up') {
    itemsRes = await supabase.from('items').select('id,owner_session_id,image_url,created_at,approx_lat,approx_lon,status,ai_metadata').eq('owner_session_id', sessionId).eq('status', 'PICKED_UP').order('created_at', { ascending: false });
  } else if (category === 'my_given_wanted') {
    const g = await supabase.from('items').select('id,owner_session_id,image_url,created_at,approx_lat,approx_lon,status,ai_metadata').eq('owner_session_id', sessionId);
    const wants = await supabase.from('wants').select('item_id').in('item_id', (g.data || []).map((i) => i.id));
    const withWant = new Set((wants.data || []).map((w) => w.item_id));
    const filtered = (g.data || []).filter((i) => withWant.has(i.id));
    itemsRes = { data: filtered, error: null };
  } else if (category === 'my_find_claimed') {
    const claims = await supabase.from('claims').select('item_id').eq('claimer_session_id', sessionId).eq('status', 'CLAIMED');
    const ids = (claims.data || []).map((c) => c.item_id);
    if (!ids.length) itemsRes = { data: [], error: null };
    else itemsRes = await supabase.from('items').select('id,owner_session_id,image_url,created_at,approx_lat,approx_lon,status,ai_metadata').in('id', ids).eq('status', 'CLAIMED').neq('owner_session_id', sessionId).order('created_at', { ascending: false });
  } else if (category === 'my_find_picked_up') {
    const claims = await supabase.from('claims').select('item_id').eq('claimer_session_id', sessionId).eq('status', 'CLAIMED');
    const ids = (claims.data || []).map((c) => c.item_id);
    if (!ids.length) itemsRes = { data: [], error: null };
    else itemsRes = await supabase.from('items').select('id,owner_session_id,image_url,created_at,approx_lat,approx_lon,status,ai_metadata').in('id', ids).eq('status', 'PICKED_UP').neq('owner_session_id', sessionId).order('created_at', { ascending: false });
  } else if (category === 'my_find_wanted') {
    const wants = await supabase.from('wants').select('item_id').eq('wanter_session_id', sessionId);
    const ids = [...new Set((wants.data || []).map((w) => w.item_id))];
    if (!ids.length) itemsRes = { data: [], error: null };
    else itemsRes = await supabase.from('items').select('id,owner_session_id,image_url,created_at,approx_lat,approx_lon,status,ai_metadata').in('id', ids).neq('owner_session_id', sessionId).order('created_at', { ascending: false });
  }

  const items = itemsRes.data || [];
  const enriched = [];
  for (const it of items) {
    const claimRes = await supabase.from('claims').select('claimer_session_id').eq('item_id', it.id).eq('status', 'CLAIMED').maybeSingle();
    const claimer = claimRes.data?.claimer_session_id ?? null;
    const wantRes = await supabase.from('wants').select('id', { count: 'exact' }).eq('item_id', it.id);
    // is_my_claim instead of exposing raw claimer id to client via Find cards
    const is_my_claim = claimer === sessionId;
    enriched.push({ ...it, is_my_claim, want_count: wantRes.count ?? 0 });
  }
  return NextResponse.json({ items: enriched }, { status: 200 });
}
