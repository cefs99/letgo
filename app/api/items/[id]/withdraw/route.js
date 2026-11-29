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
  const ownerId = body.owner_session_id ?? body.ownerSessionId ?? null;
  if (ownerId && ownerId !== userId) {
    return NextResponse.json({ status: 'not_owner', item_id: id }, { status: 403 });
  }
  const supabase = createAdminClient();
  const itemRes = await supabase.from('items').select('id,owner_session_id,status,image_url').eq('id', id).maybeSingle();
  if (itemRes.error || !itemRes.data) {
    return NextResponse.json({ status: 'not_found', item_id: id }, { status: 404 });
  }
  const item = itemRes.data;
  if (item.owner_session_id !== userId) {
    return NextResponse.json({ status: 'not_owner', item_id: id }, { status: 403 });
  }
  if (item.status !== 'AVAILABLE') {
    return NextResponse.json({ status: 'invalid_transition', item_id: id }, { status: 409 });
  }
  const imageUrl = item.image_url ?? '';
  const marker = '/item-photos/';
  let storagePath = null;
  if (imageUrl.includes(marker)) {
    storagePath = decodeURIComponent(imageUrl.split(marker)[1]?.split('?')[0] ?? null);
  }
  if (storagePath) {
    const del = await supabase.storage.from('item-photos').remove([storagePath]);
    if (del.error) console.log('[withdraw] storage delete failed', { itemId: id, storagePath, error: del.error.message });
  }
  const { error: delErr } = await supabase.from('items').delete().eq('id', id);
  if (delErr) return NextResponse.json({ status: 'error', error: delErr.message }, { status: 500 });
  return NextResponse.json({ status: 'withdrawn', item_id: id }, { status: 200 });
}
