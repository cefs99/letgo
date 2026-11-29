import { NextResponse } from 'next/server';

// Server-only probe — never import from client code. Reads MODEL_API_KEY server-side only.
export const dynamic = 'force-dynamic';

const MODEL = 'muse-ember-1.0';
const API_BASE = 'https://api.meta.ai/v1';

async function callTextProbe(apiKey) {
  const url = `${API_BASE}/chat/completions`;
  // NOTE: muse-ember-1.0 is a reasoning model — reasoning tokens are counted
  // toward max_tokens, so a small max_tokens (10/100) yields finish_reason
  // "length" with content:null. Omit max_tokens (or set a large cap) to let
  // reasoning + answer complete. Verified working shape omits max_tokens.
  const body = {
    model: MODEL,
    messages: [
      {
        role: 'user',
        content: "What is the one-word category for 'wooden chair'? Answer with one word only.",
      },
    ],
    temperature: 0,
  };
  const started = Date.now();
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  const ms = Date.now() - started;
  const text = await res.text();
  let parsed = null;
  try { parsed = JSON.parse(text); } catch {}
  // Log — never include the key
  console.log('[ember-probe] text', {
    url,
    status: res.status,
    ms,
    body: JSON.stringify(body).slice(0, 400),
    response: text.slice(0, 3000),
    tokens: parsed?.usage ?? null,
  });
  return { status: res.status, ms, requestBody: body, requestUrl: url, raw: text, parsed, usage: parsed?.usage ?? null };
}

// Small valid 1x1 PNG data URI (red pixel) — decodable by the API’s PNG decoder.
// The previous TINY_PNG was corrupt ("could not be decoded") and 400-ed.
// Verified working image bytes.
const TINY_PNG_DATA_URI =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

async function callImageProbe(apiKey) {
  const url = `${API_BASE}/chat/completions`;
  // OpenAI-compatible image input part — also omit max_tokens for same reason as text.
  const body = {
    model: MODEL,
    messages: [
      {
        role: 'user',
        content: [
          { type: 'text', text: "What is this image? Answer with one word only." },
          { type: 'image_url', image_url: { url: TINY_PNG_DATA_URI } },
        ],
      },
    ],
    temperature: 0,
  };
  const started = Date.now();
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  const ms = Date.now() - started;
  const text = await res.text();
  let parsed = null;
  try { parsed = JSON.parse(text); } catch {}
  console.log('[ember-probe] image', {
    url,
    status: res.status,
    ms,
    bodyShape: 'messages[0].content=[{type:text},{type:image_url}]',
    response: text.slice(0, 3000),
    tokens: parsed?.usage ?? null,
  });
  return { status: res.status, ms, requestBody: body, requestUrl: url, raw: text, parsed, usage: parsed?.usage ?? null };
}

export async function GET() {
  // Probe is dev-only (P0: cost protection) — never spend credits via prod route.
  if (process.env.NODE_ENV === 'production') {
    return NextResponse.json({ error: 'not available in production' }, { status: 404 });
  }
  const apiKey = process.env.MODEL_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: 'MODEL_API_KEY not set on server' }, { status: 500 });
  }
  try {
    const textProbe = await callTextProbe(apiKey);
    // Stop after one image attempt even if it fails — no retry loop.
    const imageProbe = await callImageProbe(apiKey);
    const summarize = (p) => ({
      httpStatus: p.status,
      ms: p.ms,
      requestUrl: p.requestUrl,
      requestBody: p.requestBody,
      response: p.parsed ?? p.raw,
      input_tokens: p.usage?.prompt_tokens ?? p.usage?.input_tokens ?? null,
      output_tokens: p.usage?.completion_tokens ?? p.usage?.output_tokens ?? null,
      total_tokens: p.usage?.total_tokens ?? null,
      rawText: p.raw?.slice(0, 4000),
    });
    return NextResponse.json(
      {
        model: MODEL,
        apiBase: API_BASE,
        probes: {
          text: summarize(textProbe),
          image: summarize(imageProbe),
        },
      },
      { status: 200 },
    );
  } catch (err) {
    console.log('[ember-probe] fatal', err?.message ?? err);
    return NextResponse.json({ error: err?.message ?? String(err) }, { status: 500 });
  }
}
