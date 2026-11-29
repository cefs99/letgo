import { NextResponse } from 'next/server';
import { createAdminClient } from '../../../../../lib/supabase/server';
import { getVerifiedUserId } from '../../../../../lib/supabase/verify';

export const dynamic = 'force-dynamic';

const MODEL = 'muse-ember-1.0';
const API_BASE = 'https://api.meta.ai/v1';
const ALLOWED_CATEGORIES = ['furniture', 'electronics', 'clothing', 'books', 'toys', 'kitchen', 'other'];
const ALLOWED_EXTS = new Set(['jpeg', 'jpg', 'png', 'gif', 'webp']);
const MAX_BYTES = 5 * 1024 * 1024;

// In-memory per-item guard + token budget counter (single instance, hackathon).
const _inFlight = new Set();
let _tokenBudgetUsed = 0;
const _TOKEN_BUDGET_CAP = 5_000_000; // safe threshold — Billing page is ground truth

function isTrustedStorageUrl(urlStr) {
  try {
    const u = new URL(urlStr);
    const supabaseUrl = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL);
    if (u.origin !== supabaseUrl.origin) return false;
    if (!u.pathname.startsWith('/storage/v1/object/public/item-photos/')) return false;
    return true;
  } catch {
    return false;
  }
}

async function fetchImageAsDataUriWithRetry(imageUrl) {
  // Validate before fetch (Fix 5d)
  if (!isTrustedStorageUrl(imageUrl)) return { ok: false, reason: 'untrusted_host' };
  // Allow only image extensions
  const ext = imageUrl.split('.').pop()?.split('?')[0]?.toLowerCase();
  if (ext && !ALLOWED_EXTS.has(ext)) return { ok: false, reason: 'bad_ext' };

  let lastErr = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const controller = new AbortController();
      const t = setTimeout(() => controller.abort(), 10000);
      const res = await fetch(imageUrl, { redirect: 'manual', signal: controller.signal });
      clearTimeout(t);
      if (!res.ok) {
        if (attempt === 0 && (res.status === 502 || res.status === 503)) continue;
        return { ok: false, reason: `http_${res.status}` };
      }
      if (res.status >= 300 && res.status < 400) return { ok: false, reason: 'redirect' };
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (!ct.startsWith('image/')) return { ok: false, reason: 'bad_ct' };
      const subtype = ct.split('/')[1]?.split(';')[0].trim();
      if (!['jpeg', 'jpg', 'png', 'gif', 'webp'].includes(subtype)) return { ok: false, reason: 'bad_mime' };
      const ab = await res.arrayBuffer();
      if (!ab.byteLength || ab.byteLength > MAX_BYTES) return { ok: false, reason: 'too_large' };
      const b64 = Buffer.from(ab).toString('base64');
      return { ok: true, dataUri: `data:${ct};base64,${b64}` };
    } catch (e) {
      lastErr = e;
      if (attempt === 0) continue;
    }
  }
  return { ok: false, reason: lastErr?.message || 'fetch_failed' };
}

export async function POST(req, { params }) {
  const { id } = params;
  const { userId, error: authErr } = await getVerifiedUserId(req);
  if (!userId) {
    return NextResponse.json({ status: 'unauthorized', error: authErr || 'unauthorized' }, { status: 401 });
  }
  const apiKey = process.env.MODEL_API_KEY;
  if (!apiKey) {
    console.log('[enrich] skipped — MODEL_API_KEY missing', { itemId: id });
    return NextResponse.json({ status: 'skipped', reason: 'missing_key' });
  }
  if (_tokenBudgetUsed >= _TOKEN_BUDGET_CAP) {
    console.log('[enrich] budget cap reached', { used: _tokenBudgetUsed });
    return NextResponse.json({ status: 'skipped', reason: 'budget_cap' });
  }

  const supabase = createAdminClient();
  const { data: item, error: fetchErr } = await supabase.from('items').select('*').eq('id', id).single();
  if (fetchErr || !item) {
    console.log('[enrich] fetch item failed', { itemId: id, error: fetchErr?.message ?? 'not_found' });
    return NextResponse.json({ status: 'skipped', reason: 'item_not_found' });
  }
  if (item.owner_session_id !== userId) {
    return NextResponse.json({ status: 'not_owner', item_id: id }, { status: 403 });
  }
  if (!item.image_url) {
    console.log('[enrich] skipped — no image_url', { itemId: id });
    return NextResponse.json({ status: 'skipped', reason: 'no_image' });
  }
  // Idempotent: already enriched?
  if (item.ai_metadata && typeof item.ai_metadata === 'object' && (item.ai_metadata.title || item.ai_metadata.category)) {
    return NextResponse.json({ status: 'enriched', metadata: item.ai_metadata, cached: true });
  }
  if (_inFlight.has(id)) {
    return NextResponse.json({ status: 'skipped', reason: 'already_processing' });
  }
  _inFlight.add(id);
  try {
    const img = await fetchImageAsDataUriWithRetry(item.image_url);
    if (!img.ok) {
      console.log('[enrich] image validation failed', { itemId: id, reason: img.reason });
      return NextResponse.json({ status: 'skipped', reason: img.reason });
    }
    const imageInput = img.dataUri;

    const prompt = [
      'You are a giveaway listing assistant. Examine the photo and return ONLY compact JSON, no markdown, no extra text.',
      'Shape: {"title":"<=6 words","category":"one of furniture, electronics, clothing, books, toys, kitchen, other","tags":["<=3 short tags"]}',
      'Title must be <=6 words. Category must be one of the seven values. Tags array must be 0-3 short strings (<=3 words each).',
    ].join(' ');

    const body = {
      model: MODEL,
      messages: [{ role: 'user', content: [{ type: 'text', text: prompt }, { type: 'image_url', image_url: { url: imageInput } }] }],
      temperature: 0,
    };

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    let res;
    try {
      res = await fetch(`${API_BASE}/chat/completions`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
    } catch (e) {
      clearTimeout(timer);
      console.log('[enrich] API call failed/timeout', { itemId: id, error: e?.message ?? String(e) });
      return NextResponse.json({ status: 'skipped', reason: 'api_timeout_or_network' });
    }
    clearTimeout(timer);

    const text = await res.text();
    if (!res.ok) {
      console.log('[enrich] API non-200', { itemId: id, httpStatus: res.status, body: text.slice(0, 800) });
      return NextResponse.json({ status: 'skipped', reason: 'api_error' });
    }
    let parsed;
    try { parsed = JSON.parse(text); } catch {
      console.log('[enrich] API JSON parse failed', { itemId: id, text: text.slice(0, 800) });
      return NextResponse.json({ status: 'skipped', reason: 'parse_error' });
    }
    const content = parsed.choices?.[0]?.message?.content;
    if (!content || typeof content !== 'string') {
      console.log('[enrich] empty content', { itemId: id, finish: parsed.choices?.[0]?.finish_reason, usage: parsed.usage });
      return NextResponse.json({ status: 'skipped', reason: 'empty_content' });
    }
    let jsonStr = content.trim();
    const fence = jsonStr.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fence) jsonStr = fence[1].trim();
    else { const obj = jsonStr.match(/\{[\s\S]*\}/); if (obj) jsonStr = obj[0]; }
    let enriched;
    try { enriched = JSON.parse(jsonStr); } catch {
      console.log('[enrich] enrichment JSON invalid', { itemId: id, content: content.slice(0, 600) });
      return NextResponse.json({ status: 'skipped', reason: 'invalid_json' });
    }
    let title = String(enriched.title ?? '').trim();
    if (!title) title = 'Untitled item';
    title = title.split(/\s+/).slice(0, 6).join(' ');
    let category = String(enriched.category ?? '').toLowerCase().trim();
    if (!ALLOWED_CATEGORIES.includes(category)) category = 'other';
    let tags = Array.isArray(enriched.tags) ? enriched.tags.map((t) => String(t ?? '').trim()).filter(Boolean).slice(0, 3).map((t) => t.split(/\s+/).slice(0, 3).join(' ').slice(0, 28)) : [];
    const metadata = { title, category, tags };
    const { error: upErr } = await supabase.from('items').update({ ai_metadata: metadata }).eq('id', id);
    if (upErr) {
      console.log('[enrich] update ai_metadata failed', { itemId: id, error: upErr.message });
      return NextResponse.json({ status: 'skipped', reason: 'db_update_failed' });
    }
    const usage = parsed.usage || {};
    const total = usage.total_tokens ?? ( (usage.prompt_tokens ?? 0) + (usage.completion_tokens ?? 0) );
    _tokenBudgetUsed += total;
    console.log('[enrich] success', { itemId: id, metadata, usage, budgetUsedAfter: _tokenBudgetUsed });
    return NextResponse.json({ status: 'enriched', metadata, cached: false });
  } finally {
    _inFlight.delete(id);
  }
}
