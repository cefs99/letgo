# LetGo submission trace (compiled from docs/prompt-trace.md)

Budget: **$10.00 Meta Model API credits (hard cap)**. App runtime model for all prompts: `muse-ember-1.0`. CLI costs in the source trace were `no_allowance`/`null` (tokens only). Earlier versions displayed a $0.00 placeholder; actual per-prompt costs are unknown. The official Meta Usage/Billing screenshot is the authoritative evidence for total spending.

## CLI prompt log (docs/prompt-trace.md)

| # | Prompt (summary) | Model | Input | Output | Cost |
|---|---|---|---|---|---|
| 1 | Merge PR #2 (V0 mobile Give → Find → Claim shell, feat/v0-mobile-shell); create docs/prompt-trace.md | muse-ember-1.0 | 4083743 | 22735 | Unknown |
| 2 | Supabase setup: install @supabase/supabase-js + @supabase/ssr; lib/supabase/client.js + server.js; .env.local.example + .env.local | muse-ember-1.0 | 1652863 | 19545 | Unknown |
| 3 | V0 schema migration supabase/migrations/001_v0_schema.sql (items + claims + constraints + storage bucket + RLS) | muse-ember-1.0 | 2078251 | 15692 | Unknown |
| 4 | Supabase Auth anonymous sign-in (components/AnonAuthProvider.js + lib/supabase/session.js) | muse-ember-1.0 | 3685307 | 11189 | Unknown |
| 5 | Replace mock capture with real Give flow (geolocation + background item-photos upload + items AVAILABLE insert) | muse-ember-1.0 | 2422831 | 8639 | Unknown |
| 6 | Fix-up: replace crypto.randomUUID with secure-context-safe uuid helper (lib/uuid.js) | muse-ember-1.0 | 2488457 | 3366 | Unknown |
| 7 | Location-privacy: coarsen approx_lat/approx_lon to 3 decimals (100 m) in lib/location.js | muse-ember-1.0 | 3231666 | 3676 | Unknown |
| 8 | Replace mock Find with live data (Supabase AVAILABLE query, haversine approx bands, live counts, about labels, empty state) | muse-ember-1.0 | 4189740 | 8870 | Unknown |
| 9 | Wire real claim: atomic Postgres claim_item with FOR UPDATE row lock, POST /api/items/[id]/claim | muse-ember-1.0 | 5098578 | 9089 | Unknown |
| 10 | Finish lifecycle: giver-only CLAIMED→PICKED_UP via picked_up_item RPC + POST /api/items/[id]/picked-up | muse-ember-1.0 | 4303906 | 6825 | Unknown |
| 11 | PWA + iPhone polish (manifest, icons, viewport/theme-color, human permission messages; no SW) | muse-ember-1.0 | 10747963 | 14469 | Unknown |
| 12 | Ember capability probes (server-only POST /chat/completions, text + image OpenAI parts, logs status/tokens, docs/ember-capabilities.md) | muse-ember-1.0 | 6874944 | 12453 | Unknown |
| 13 | AI enrichment (fire-and-forget POST /api/items/[id]/enrich, muse-ember image JSON, normalized store to ai_metadata, non-blocking) | muse-ember-1.0 | 12904588 | 21861 | Unknown |
| 14 | E2E checklist (docs/e2e-checklist.md, five criteria, seed/reset guidance, two-device run notes) | muse-ember-1.0 | 10594903 | 15054 | Unknown |
| 15 | Keep CLAIMED visible in Find + Want signal (005_wants.sql, want_item RPC, POST/GET /want, badge/dimmed) | muse-ember-1.0 | 10022912 | 11292 | Unknown |
| 16 | Fix CLAIMED RLS visibility (006_items_read_claimed.sql: AVAILABLE+CLAIMED SELECT, PICKED_UP hidden) | muse-ember-1.0 | 3512394 | 2164 | Unknown |
| 17 | Giver WITHDRAW in Find (grid+detail, server owner check, delete row+photo, optimistic removal) | muse-ember-1.0 | 8045311 | 6831 | Unknown |
| 18 | Submission artifacts (demo-script 180s, compiled submission-trace) | muse-ember-1.0 | 3749339 | 3762 | Unknown |
| 19 | Local API test (scripts/api-test.sh six-step owner lifecycle, 007 claim owner check, docs/api-test-log.md) | muse-ember-1.0 | 23209760 | 27473 | Unknown |
| 20 | UNCLAIM (008_unclaim.sql, POST /unclaim, CLAIMED-only UI for claimer) | muse-ember-1.0 | 13815750 | 6232 | Unknown |
| 21 | Detail cleanup (Status text removed, one Claimed badge) + multi-device flow g1–h (distinct session/coords, Want 1→1, unclaim→reclaim→pickup, log appended) | muse-ember-1.0 | 23571233 | 15904 | Unknown |
| 22 | 3-device spec (W2 hint fix, 009 want owner/claimer checks, scripts/api-test-3device.sh G1–W6, log appended) | muse-ember-1.0 | 12856761 | 20276 | Unknown |
| 23 | Me tab (Give / Me / Find, GET /api/me six counts, Me screen live counts) | muse-ember-1.0 | 51242281 | 40022 | Unknown |
| 24 | Claimed-by-You vs Claimed badge (Find grid claimer map + detail wanterMeta, same badge style) | muse-ember-1.0 | 13942568 | 9424 | Unknown |
| 25 | Me tappable (GET /api/me/items, filtered view, same Find cards) | muse-ember-1.0 | 70579987 | 52182 | Unknown |
| 26 | Fix pending-session orphan (ensureAnonSession, never insert 'pending-session') | muse-ember-1.0 | 30641647 | 17842 | Unknown |
| 27 | P0 authz (verified Supabase Auth via verify.js, revoke public grants 011, is_my_claim, no pickup_note, negative tests, PR authz-p0) | muse-ember-1.0 | 75582325 | 54694 | Unknown |
| 28 | Final PR fixes (#4/#5/#6: /want loop, enrich auth+idempotent/validation, 012 hardening, withdraw race+storage, probe dev-only, trace $ note, merge) | muse-ember-1.0 | 125645539 | 75874 | Unknown |
| 29 | Polish/text-copy #18 Part 1 (brand tagline, Me Giving/Findings, Remove listing/Release claim, honest claim copy, metadata) | muse-ember-1.0 | 29135199 | 10580 | Unknown |
| 30 | PR review fix #18 (Mark as picked up, honest claim copy) | muse-ember-1.0 | 8548882 | 4337 | Unknown |
| 31 | Polish 18b (unified header, Give top group, Me density no-scroll, Find dark-ink header) | muse-ember-1.0 | 50739573 | 20517 | Unknown |
| 32 | Polish 18c (dark Find, one-row header) | muse-ember-1.0 | 35637531 | 15194 | Unknown |
| 33 | Polish black text on AI tag chips (#18) | muse-ember-1.0 | 7473502 | 2115 | Unknown |
| 34 | Polish claimed badge on photo + bottom Back (#18) | muse-ember-1.0 | 6661382 | 2834 | Unknown |
| 35 | Polish center bottom Back link (#18) | muse-ember-1.0 | 6993175 | 1994 | Unknown |
| 36 | Docs refresh submission trace with rows 29-35 (#18) | muse-ember-1.0 | 11925809 | 4301 | Unknown |

**Totals (sum of the rows above, calculated from the trace log — do not invent):**

- Input tokens: **697,890,600**
- Output tokens: **579,307**
- Total tokens: **698,469,907**
- CLI per-prompt dollar costs: **Unknown** (not zero).
- Historical owner-reported spending: $8.97 of $10 on November 29 (before 18g).
- Latest owner-reported balance: **$0.86 remaining / $9.14 spent**. The published demo describes approximately $9.15 spent. Both are provisional; reconcile with the final Meta Usage screenshot (November 23–December 2, Muse Ember filter) supplied with submission. Do not treat either figure as independently verified.

Verification: `python3` sum of `docs/prompt-trace.md` rows 1–36 yields the totals above.

## Ember API usage from the app (`docs/ember-capabilities.md` + route logs)

All app-side calls use `https://api.meta.ai/v1/chat/completions`, model `muse-ember-1.0`, `Bearer $MODEL_API_KEY` (server-only). No key appears in the doc or logs (`git grep MODEL_API_KEY` returns only the placeholder).

- **Probes (one-time, before enrichment):**
  - Text probe (`wooden chair` → `furniture`): HTTP 200, `finish_reason: stop`, **26 prompt / 162 completion = 188 total** (151 reasoning).
  - Image probe (1×1 red PNG `image_url`, red pixel → `Red`): HTTP 200, `finish_reason: stop`, **22 prompt / 1844 completion = 1866 total** (1834 reasoning).
  - Probe total: **48 in / 2006 out = 2054 tokens**. Reasoning dominates (see `docs/ember-capabilities.md`).

- **Enrichment (`POST /api/items/[id]/enrich`, fire-and-forget from Give):**
  - Per-item: one `POST /chat/completions` with `temperature:0`, image part + compact JSON prompt. Exact token counts are **per-call variable** (depend on photo + reasoning) and are logged server-side as `[enrich] success` `usage` in `npm run start` output — **not aggregated in `docs/prompt-trace.md`**, so a single total is **unknown** without re-querying those logs. Mark as **unknown** here.
  - No key → skipped, no API cost; timeout/non-200/invalid JSON → logged server-side, `ai_metadata` left empty. Failed inference requests may still incur charges; actual cost depends on Meta Billing and is not separately aggregated in these logs.

**Compiled cost note:** Token counts are documented above; actual dollar cost varies and must be taken from the Meta Billing page. CLI totals are not total API usage or actual spend. The documented runtime calls use `muse-ember-1.0`; no chat interface was built.
