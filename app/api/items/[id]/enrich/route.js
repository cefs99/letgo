import { NextResponse } from 'next/server';
import { createAdminClient } from '../../../../../lib/supabase/server';

export const dynamic = 'force-dynamic';

const MODEL = 'muse-ember-1.0';
const API_BASE = 'https://api.meta.ai/v1';
const ALLOWED_CATEGORIES = ['furniture', 'electronics', 'clothing', 'books', 'toys', 'kitchen', 'other'];

async function toDataUri(imageUrl) {
  try {
    const res = await fetch(imageUrl);
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length === 0 || buf.length > 5 * 1024 * 1024) return null;
    const ct = res.headers.get('content-type') || 'image/jpeg';
    return `data:${ct};base64,${buf.toString('base64')}`;
  } catch {
    return null;
  }
}

export async function POST(req, { params }) {
  const { id } = params;
  const apiKey = process.env.MODEL_API_KEY;
  if (!apiKey) {
    console.log('[enrich] skipped — MODEL_API_KEY missing', { itemId: id });
    return NextResponse.json({ status: 'skipped', reason: 'missing_key' });
  }

  const supabase = createAdminClient();
  const { data: item, error: fetchErr } = await supabase.from('items').select('*').eq('id', id).single();
  if (fetchErr || !item) {
    console.log('[enrich] fetch item failed', { itemId: id, error: fetchErr?.message ?? 'not_found' });
    return NextResponse.json({ status: 'skipped', reason: 'item_not_found' });
  }
  if (!item.image_url) {
    console.log('[enrich] skipped — no image_url', { itemId: id });
    return NextResponse.json({ status: 'skipped', reason: 'no_image' });
  }

  // Image input was verified in Prompt 10 (YES). Send the photo. Prefer a
  // data URI so the call does not depend on storage robots.txt rules.
  const dataUri = await toDataUri(item.image_url);
  const imageInput = dataUri ?? item.image_url;

  const prompt = [
    'You are a giveaway listing assistant. Examine the photo and return ONLY compact JSON, no markdown, no extra text.',
    'Shape: {"title":"<=6 words","category":"one of furniture, electronics, clothing, books, toys, kitchen, other","tags":["<=3 short tags"]}',
    'Title must be <=6 words. Category must be one of the seven values. Tags array must be 0-3 short strings (<=3 words each).',
  ].join(' ');

  const body = {
    model: MODEL,
    messages: [
      {
        role: 'user',
        content: [
          { type: 'text', text: prompt },
          { type: 'image_url', image_url: { url: imageInput } },
        ],
      },
    ],
    temperature: 0,
    // Omit max_tokens — reasoning model needs headroom (see ember-probe).
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  let res;
  try {
    res = await fetch(`${API_BASE}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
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
  try {
    parsed = JSON.parse(text);
  } catch {
    console.log('[enrich] API JSON parse failed', { itemId: id, text: text.slice(0, 800) });
    return NextResponse.json({ status: 'skipped', reason: 'parse_error' });
  }

  const content = parsed.choices?.[0]?.message?.content;
  if (!content || typeof content !== 'string') {
    console.log('[enrich] empty content', {
      itemId: id,
      finish: parsed.choices?.[0]?.finish_reason,
      usage: parsed.usage,
      content: String(content ?? '').slice(0, 300),
    });
    return NextResponse.json({ status: 'skipped', reason: 'empty_content' });
  }

  let jsonStr = content.trim();
  const fence = jsonStr.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) jsonStr = fence[1].trim();
  else {
    const obj = jsonStr.match(/\{[\s\S]*\}/);
    if (obj) jsonStr = obj[0];
  }

  let enriched;
  try {
    enriched = JSON.parse(jsonStr);
  } catch {
    console.log('[enrich] enrichment JSON invalid', { itemId: id, content: content.slice(0, 600) });
    return NextResponse.json({ status: 'skipped', reason: 'invalid_json' });
  }

  let title = String(enriched.title ?? '').trim();
  if (!title) title = 'Untitled item';
  title = title.split(/\s+/).slice(0, 6).join(' ');

  let category = String(enriched.category ?? '').toLowerCase().trim();
  if (!ALLOWED_CATEGORIES.includes(category)) category = 'other';

  let tags = Array.isArray(enriched.tags) ? enriched.tags : [];
  tags = tags
    .map((t) => String(t ?? '').trim())
    .filter(Boolean)
    .slice(0, 3)
    .map((t) => t.split(/\s+/).slice(0, 3).join(' ').slice(0, 28));

  const metadata = { title, category, tags };

  const { error: upErr } = await supabase.from('items').update({ ai_metadata: metadata }).eq('id', id);
  if (upErr) {
    console.log('[enrich] update ai_metadata failed', { itemId: id, error: upErr.message });
    return NextResponse.json({ status: 'skipped', reason: 'db_update_failed' });
  }

  console.log('[enrich] success', { itemId: id, metadata, usage: parsed.usage });
  return NextResponse.json({ status: 'enriched', metadata });
}
