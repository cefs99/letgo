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
  // Conditional delete first (owner + AVAILABLE) to race-proof against concurrent claim.
  const { error: delErr, data: deletedRows } = await supabase.from('items').delete().eq('id', id).eq('owner_session_id', userId).eq('status', 'AVAILABLE').select('id');
  if (delErr) return NextResponse.json({ status: 'error', error: delErr.message }, { status: 500 });
  if (!deletedRows || deletedRows.length === 0) {
    // Row changed under us (e.g. became CLAIMED) — do not delete storage.
    return NextResponse.json({ status: 'invalid_transition', item_id: id }, { status: 409 });
  }
  // Only delete storage if the path is verified owner-prefixed in the trusted bucket.
  let storagePath = null;
  const imageUrl = item.image_url ?? '';
  try {
    const supabaseUrl = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL);
    const publicPrefix = `/storage/v1/object/public/item-photos/`;
    if (imageUrl.startsWith(supabaseUrl.origin + publicPrefix)) {
      const candidate = decodeURIComponent(imageUrl.slice(supabaseUrl.origin.length + publicPrefix.length).split('?')[0]);
      if (candidate && candidate.startsWith(userId + '/')) {
        storagePath = candidate;
      }
    }
  } catch {}
  if (storagePath) {
    const del = await supabase.storage.from('item-photos').remove([storagePath]);
    if (del.error) console.log('[withdraw] storage delete failed', { itemId: id, storagePath, error: del.error.message });
  }
  return NextResponse.json({ status: 'withdrawn', item_id: id }, { status: 200 });
}
