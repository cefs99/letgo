# LetGo 3-minute demo script (180 s max)

**Setup (0:00–0:15):** HTTPS tunnel open on two devices (iPhone + desktop Chrome Incognito). Say: *“This is LetGo — a zero-input giveaway loop. Watch a photo become nearby inventory in seconds.”* Camera ready, `MODEL_API_KEY` set for enrichment.

**Shot 1 — Give, no typing (0:15–0:45 — 30 s)**
- On Device A (desktop or iPhone): Show the dark `GIVE / Take a photo.` screen. Say: *“No titles, no price, no form — just the shutter.”*
- Tap shutter → file picker → pick a real photo (chair). Speak: *“The strip shows it instantly. Publishing never waits for AI.”*
- Point to `captureStatus` (`1 item added`). On second monitor, briefly flash Table Editor `items` row `AVAILABLE` to prove backend write. Say: *“Item published to Supabase + Storage.”*
- **Cue:** Before `step1-strip.jpg`, before/after Table Editor.

**Shot 2 — Find, nearby bands (0:45–1:15 — 30 s)**
- On Device B (second Incognito / other phone): say *“Same app, different session — no login.”* Show `letgo.sessionId` in DevTools (different UUID).
- Switch to Find: live bucket list `about ≤5/10/15/30 min away` with counts from Supabase (no hard-coded numbers). Tap `about ≤30`, grid shows the real photo with `about ≤… (approx distance, not a routed ETA)`.
- Say: *“Every label says ‘about’. Bands are a haversine*12 min placeholder until routing — never a measured ETA.”*

**Shot 3 — Claim, second rejected (1:15–1:55 — 40 s)**
- On B, open detail → CLAIM. Speak: *“Server decides, not the client — atomic `claim_item` with a row lock.”* Item stays as `Claimed` badge (dimmed) with no Claim button.
- From third window or curl `POST /api/items/<id>/claim`, show `{status:"already_claimed"}` and the detail `Already claimed — someone grabbed it first.` Evidence `step3-claim-race.txt`.
- Say: *“One winner, one clear loser. Now the row stays visible for Want, not deleted.”* Mention `claims` table count 1.

**Shot 4 — Privacy (1:55–2:25 — 30 s)**
- Show `approx_lat/approx_lon` in Table Editor — 3 decimals (100 m). Say: *“Only coarsened coordinates are ever stored.”*
- Show Network tab on Find: response contains only `approx_*`, no `latitude` raw. Point to map dot and `about ≤…` instead of a street address.
- Speak: *“No exact home spot ever leaves the device. Enrichment also never sees it.”* Optionally deny location → banner `Location permission denied…` still publishes with `null`.

**Shot 5 — Ember enrichment, asynchronous (2:25–3:00 — 35 s)**
- Cut to two item details side-by-side: left `ai_metadata=null` (just photo + distance), right after 5–10 s `title="Wooden chair" / category=furniture / tags=[wood, chair, seat]` (before/after). Say: *“Enrichment is fire-and-forget — the item was already AVAILABLE. Ember labeled it in the background.”*
- Show `ai_metadata` JSON in Table Editor for both rows. Note: server log `[enrich] success` with usage, giver saw no spinner. End on Detail with `furniture` pill.
- Close: *“Zero typing, approximate everywhere, atomic claims, and AI that never blocks publishing.”*

**Tally:** 15 + 30 + 30 + 40 + 30 + 35 = 180 s. Camera + location + claim + privacy + enrichment each have a on-screen artifact (strip, band count, `already_claimed`, 3-decimal row, `ai_metadata` diff).
