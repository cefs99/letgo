# LetGo V0 E2E Checklist — two-device demo

Run on **two devices** (iPhone + a second browser) against the running app.
Each step needs a **pass/fail** and the evidence file/row noted in the right column.
Do not mark passed without that evidence. Screenshots: `npx playwright screenshot` or phone Cmd+Shift+4 → save under `/tmp` with the names below. DB evidence: Table Editor / SQL Editor screenshot or `select` output.

## Setup (do once)

1. Ensure **Anonymous sign-ins** enabled (Dashboard → Auth → Providers → Anonymous). See `AnonAuthProvider` disabled banner if not.
2. Run migrations in order in SQL Editor: `001_v0_schema.sql` → `002_allow_null_coords.sql` → `003_claim_function.sql` → `004_pickup_function.sql` → `005_wants.sql` (see `supabase/migrations/`).
3. Ensure `item-photos` bucket is `public` and policies from `001` exist (Storage → item-photos).
4. `MODEL_API_KEY` set in `.env.local` for the enrichment check (see `docs/ember-capabilities.md`); leave unset for the no-key check.
5. Serve over HTTPS (Safari needs a secure context): `npm run build && npm run start -- -p 3000` then an HTTPS tunnel — `npx cloudflared tunnel --url http://localhost:3000` or `npx ngrok http 3000` — open the tunnel URL on both devices. Also `GET /api/items/<id>/want` and `POST /api/items/<id>/want` must be deployed (both are in this build).

## Step 1 — Giver posts a free item without typing

**Steps (Device A, desktop or iPhone):**
1. Run `npm run build && npm run start -- -p 3000` → tunnel → open tunnel URL in **Chrome Incognito (A)**.
2. Give → tap shutter → pick 1 photo (desktop: file picker; iPhone: `capture="environment"`). Verify strip shows the photo **immediately** (screenshot `step1-strip.jpg`).
3. Wait ~2 s → check **Table Editor → items** has a new row `status=AVAILABLE`, `image_url` set, `owner_session_id=<A id>`, `approx_lat/approx_lon` present (coarsened). Evidence: DB row screenshot `step1-row.png` (keep id/created_at/status/image_url visible).
4. Record **A session id:** DevTools Console → `localStorage.getItem('letgo.sessionId')` → save as `A=id…` in the results table at the bottom.

**Pass when:** no keyboard field was used, strip <300 ms, row `AVAILABLE` exists, `owner_session_id` is A.
**Fail if:** row missing, prompt for title/price/description appeared, or exact location column exists.

## Step 2 — Second device sees it in nearby inventory

**Steps (Device B = second private window or iPhone):**
1. Open same tunnel URL in **incognito/B (Firefox Private / Chrome Incognito)**. Verify **two different** session ids: `localStorage.getItem('letgo.sessionId')` in each window differs (acceptance). Reload either → same id.
2. B → Find → wait for live counts (log shows `bucketCounts` from Supabase). Item from Step 1 appears in the correct band (`≤5/≤10/≤15/≤30` — all labels say `about ≤…`). Evidence: screenshot `step2-b-grid.jpg` showing the photo in the grid.
3. Check counts vs DB: `select status, count(*) from items where status='AVAILABLE' group by status;` count in that band equals `bucketCounts[band]` (see `loadFind` in `app/page.js`). Record band + count.

**Pass when:** B sees A’s item without refresh, counts match DB.
**Fail if:** hardcoded `18/43/91/237` or demo emoji appear (`git grep -n "237\|demoItems"` should be empty).

## Step 3 — Finder claims it and second claim is rejected (claimed stays visible, Want appears)

**Steps (expose race):**
1. B → open item detail → tap **CLAIM** → `POST /api/items/<id>/claim` 200 `claimed` → UI shows `CLAIMED` **and the row stays in Find** with a `Claimed` badge and no Claim button (grid dimmed). Evidence: screenshot `step3-b-claimed.jpg` + Table Editor `items.status=CLAIMED` and `claims` row (`claimer_session_id=B id`). Image `step3-b-claimed-row.png`.
2. Back in B → refresh → item **still appears** in its band as Claimed (band counts include AVAILABLE+CLAIMED). In a **third** incognito window C, open Find → same Claimed item is visible with badge, not gone. Evidence: `step3-c-stays-claimed.jpg`. A `PICKED_UP` item (after giver marks picked up) *does* disappear.
3. Double-claim: duplicate B’s claim POST manually: `curl -X POST <tunnel>/api/items/<id>/claim -H "Content-Type: application/json" -d '{"claimer_session_id":"<any-id>"}'`. Expect `{status:"already_claimed"}` (and `items` stays `CLAIMED`). Second browser tapping CLAIM as fast as possible should also yield `Already claimed — someone grabbed it first.` Record both outcomes. Evidence: API response screenshot `step3-claim-race.txt`.
4. **Want:** In a second browser (or same B after claim is owned by B, use a third C as wanter), open the Claimed detail → tap **Want one like this** → `POST /api/items/<id>/want` → `wanted`, count increments by exactly one, button changes to `You want one like this`, count line `N people want one like this` includes you. Tap again → `already_wanted`, count unchanged (no double count). Evidence: `step3-want.jpg` + `select * from wants where item_id='<id>';` count == 1. Giver viewing their own Claimed item sees the same count and **no** Want button (hidden from giver and claimer).

**Pass when:** first wins, second is `already_claimed`, `claims` count == 1, claimed stays visible with badge + no Claim button, Want +1 then `already_wanted` no double count, giver does not see Want, Claimed+Want counts match `wants` table.

## Step 4 — Neither side sees sensitive location prematurely

**Steps:**
1. **DB:** `select approx_lat, approx_lon, pg_catalog.pg_typeof(approx_lat) from items where id='<id>';` — values have **≤3 decimals** (100 m). Evidence: `step4-coarse.png`. No `exact*` column exists (`select column_name from information_schema.columns where table_name='items';`).
2. **Network:** DevTools → Network → filter `item-photos` and `items` queries — the `select` on `loadFind` returns only `id,image_url,approx_lat,approx_lon,status,ai_metadata,pickup_note` (coarsened). The raw `pos.coords.latitude/longitude` is only transient in `getPosition()` and never appears in the response JSON. Evidence: Network screenshot `step4-network.png` + `git grep -n "approx_lat\|latitude" app/page.js` shows only `coarse.lat/coarse.lon`.
3. **UI:** Item detail map shows only `about ≤… (approx distance)` and the dot. No raw coordinate text anywhere. Evidence: detail screenshot `step4-map.jpg`.

**Pass when:** stored are 3 decimals, responses carry only coarsened, UI shows only approximate.

## Step 5 — Demo runs on iPhone Safari via HTTPS

**Steps (iPhone):**
1. With the tunnel from Setup, open it in **Safari** (iPhone). Tap **Share → Add to Home Screen** → launches `standalone` (`display: standalone`, `themeColor #0b0b0b`, `manifest: /manifest.json`, `viewportFit: cover` in `app/layout.js` → `viewport` + `appleWebApp`). Evidence: screenshot `step5-homescreen.jpg` and standalone launch without Safari chrome.
2. Camera: shutter → `capture="environment"` opens rear camera; pick photo → strip shows it, row `AVAILABLE`. Evidence: `step5-camera.jpg` + row screenshot.
3. Geolocation allow → item publishes with coarsened coords. **Deny** → banner `Location permission denied. Turn it on in Settings…` in Give/Find, item still publishes with `null` coords (`002_allow_null_coords`). **Unavailable** (airplane mode + deny) → `Position unavailable right now…`. Never blank/crash. Evidence: three screenshots `step5-geo-allow.jpg` / `step5-geo-deny.jpg` / `step5-geo-unavailable.jpg`.

**Pass when:** Add-to-Home-Screen offers/installs, standalone launches, camera+geo work, all three permission states show readable messages.
**Note:** If not yet deployed (Prompt 12), the tunnel satisfies HTTPS; otherwise re-run after deploy.

## Seed/demo content guidance

V0 ships **empty** — never seed with fabricated rows. To record a clean demo:

**Create 3–5 real items:**
1. With `MODEL_API_KEY` set, go to a quiet room (consistent light) and use **your own** photos of real giveaways (chair, lamp, books, etc.). Give → shutter → picker → upload → wait for `ai_metadata` (check `items.ai_metadata` in Table Editor — should show `title/category/tags`).
2. Space them ~200 m apart by physically moving (or vary location to get different bands) so the Find grid shows at least one per band you want on camera. After each, reload Find in the second browser to confirm band.
3. Keep `owner_session_id` consistent: use the same A profile for all gives so `My claimed → Mark picked up` appears together. Record session ids.
4. Record demo with the tunnel URL open on iPhone — capture camera, geolocation prompt, claim race, and `Mark picked up` steps above.

**Reset after recording:**
1. **PICKED_UP then soft-delete:** For each demo item, as giver `Give → My claimed → Mark picked up` (sets `PICKED_UP`), then delete rows: `DELETE FROM claims WHERE item_id IN (SELECT id FROM items WHERE owner_session_id='<A id>'); DELETE FROM items WHERE owner_session_id='<A id>';` (run in SQL Editor).
2. Clear storage: Storage → `item-photos` → bucket folder `<A id>` → Select all → Delete.
3. Clear browser: each profile → DevTools → Application → Local Storage → `letgo.sessionId` + `sb-*-auth-token` → Clear + reload (new anon id). Bucket empty → Find empty state `Nothing nearby yet …`

Minimal reset SQL (copy/paste, replace `<A id>`):

```sql
DELETE FROM public.claims WHERE item_id IN (SELECT id FROM public.items WHERE owner_session_id='<A id>');
DELETE FROM public.items WHERE owner_session_id='<A id>';
```

Admin reset (all data):

```sql
TRUNCATE public.claims, public.items RESTART IDENTITY;
-- plus Storage → item-photos → empty
```

## Results (fill during the run)

| # | Criterion | Pass/Fail | Evidence file/row |
|---|-----------|-----------|-------------------|
| 1 | Giver posts without typing |  |  |
| 2 | B sees in nearby, counts match DB |  |  |
| 3 | Claim wins once, second `already_claimed`, item gone |  |  |
| 4 | No raw coords stored/returned, 3 decimals, map only approx |  |  |
| 5 | iPhone standalone, camera+geo, human deny/unavailable msgs |  |  |

Run `npm run build` after any fix and re-record the failed row.
