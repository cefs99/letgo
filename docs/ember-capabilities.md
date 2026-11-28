# Muse Ember capabilities — verified probes (muse-ember-1.0)

Server-only probes via `app/api/ember-probe/route.js` (GET) calling `https://api.meta.ai/v1/chat/completions` with `Bearer $MODEL_API_KEY` (server-only). Both probes ran once; no retry loop.

## Summary — yes/no

- Text input: **YES** — one-word category for "wooden chair" returned `furniture` (HTTP 200, `finish_reason: stop`).
- Image input: **YES** — 1×1 red pixel PNG as `image_url` returned `Red` (HTTP 200, `finish_reason: stop`), proving the OpenAI-compatible `messages[].content` image part is accepted.

Model: `muse-ember-1.0`
Base: `https://api.meta.ai/v1`
Endpoint: `POST /chat/completions`

## Working request shape

Headers (server only, never client):

```http
Authorization: Bearer $MODEL_API_KEY
Content-Type: application/json
```

### 1) Text (worked)

```json
{
  "model": "muse-ember-1.0",
  "messages": [
    { "role": "user", "content": "What is the one-word category for 'wooden chair'? Answer with one word only." }
  ],
  "temperature": 0
}
```

No `max_tokens` / `max_completion_tokens` — this model is a reasoning model whose reasoning tokens count toward the limit, so small caps (10/100/200) give `finish_reason: length` with `content: null`. Omitting the limit lets reasoning + answer complete.

Response excerpt (HTTP 200):

```json
{
  "id": "chatcmpl-01a220bd-b17a-70a7-9afe-0dd2a3cb1827",
  "choices": [{ "finish_reason": "stop", "message": { "content": "furniture", "role": "assistant" } }],
  "usage": { "prompt_tokens": 26, "completion_tokens": 162, "total_tokens": 188, "completion_tokens_details": { "reasoning_tokens": 151 } }
}
```

### 2) Image (worked)

```json
{
  "model": "muse-ember-1.0",
  "messages": [
    {
      "role": "user",
      "content": [
        { "type": "text", "text": "What is this image? Answer with one word only." },
        { "type": "image_url", "image_url": { "url": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==" } }
      ]
    }
  ],
  "temperature": 0
}
```

Response excerpt (HTTP 200):

```json
{
  "id": "chatcmpl-01a220bd-cbb6-728f-b443-2e7182231853",
  "choices": [{ "finish_reason": "stop", "message": { "content": "Red", "role": "assistant" } }],
  "usage": { "prompt_tokens": 22, "completion_tokens": 1844, "total_tokens": 1866, "completion_tokens_details": { "reasoning_tokens": 1834 } }
}
```

Notes on shape:

- Valid image bytes matter: a corrupt/truncated `image/png` payload 400s with `invalid image data … could not be decoded`.
- Remote `image_url` fetching is gated by `robots.txt` (`media_url_robots_disallowed` for https://picsum.photos); `data:` URIs are the reliable V0 test vehicle.
- Image-only models (`muse-image-1.0`) are **not** supported on `/chat/completions` (`image models are only supported on the /v1/responses API`).

## Token cost of each probe

- Text: **26 in / 162 out=188 total** (151 reasoning, 11 non-reasoning). Client cost within a few cents; no retry.
- Image: **22 in / 1844 out=1866 total** (1834 reasoning). Image reasoning dominates; keep V0 image prompts short and avoid loops.

Method: `curl http://localhost:3005/api/ember-probe` (or browser) — both probes log `httpStatus`, `response`, and `usage` without ever printing `$MODEL_API_KEY`.

