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
  const ownerSessionId = body.owner_session_id ?? body.ownerSessionId ?? null;
  if (!ownerSessionId || typeof ownerSessionId !== 'string' || !ownerSessionId.trim()) {
    return NextResponse.json({ status: 'error', error: 'missing owner_session_id' }, { status: 400 });
  }

  const supabase = createAdminClient();

  const itemRes = await supabase.from('items').select('id,owner_session_id,status,image_url').eq('id', id).maybeSingle();
  if (itemRes.error || !itemRes.data) {
    return NextResponse.json({ status: 'not_found', item_id: id }, { status: 404 });
  }
  const item = itemRes.data;

  // Server-side owner check — never trust the client alone.
  if (item.owner_session_id !== ownerSessionId) {
    return NextResponse.json({ status: 'not_owner', item_id: id }, { status: 403 });
  }
  if (item.status !== 'AVAILABLE') {
    return NextResponse.json({ status: 'invalid_transition', item_id: id }, { status: 409 });
  }

  // Delete the photo from the bucket (best-effort).
  const imageUrl = item.image_url ?? '';
  const marker = '/item-photos/';
  let storagePath = null;
  if (imageUrl.includes(marker)) {
    storagePath = decodeURIComponent(imageUrl.split(marker)[1]?.split('?')[0] ?? null);
  }
  if (storagePath) {
    const del = await supabase.storage.from('item-photos').remove([storagePath]);
    if (del.error) {
      console.log('[withdraw] storage delete failed', { itemId: id, storagePath, error: del.error.message });
      // Continue to delete the row anyway — row is the source of truth for Find visibility.
    }
  }

  const { error: delErr } = await supabase.from('items').delete().eq('id', id);
  if (delErr) {
    return NextResponse.json({ status: 'error', error: delErr.message }, { status: 500 });
  }

  return NextResponse.json({ status: 'withdrawn', item_id: id }, { status: 200 });
}
