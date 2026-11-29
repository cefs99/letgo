# LetGo 3-Device Test Cases

Explicit, executable test cases for the full multi-device lifecycle.
This is the master test case file — new features are added here as new groups.
The Muse CLI (Ember) executes this file: implement the test script (bash + curl),
implement the withdraw-hint fix (W2), run every case, and report PASS/FAIL per case.

## Scope

This test verifies the app's use-case logic only: Give, Find by distance, Claim, Unclaim, Want, Withdraw, and the permission rules between devices. It does NOT test the vision model. Ember's photo recognition is already proven (enrich returned correct titles for the red mug, black lamp, dress, etc.), so **no case in this file asserts ai_metadata or any enrich output**. The photos are fixtures only — their content does not matter, and whether enrich populates ai_metadata or leaves it empty is not a pass/fail condition.

## Setup

- Start from cleared tables: items, claims, wants all 0 (verify with `Prefer: count=exact`).
- Use the anon key exactly as the browser client does (never print keys). Do not use the service-role key for app-facing calls.
- Photos (all JPEG, provided by Li 2026-11-28): Item 1 = `/Users/rahiadministrator/Downloads/Antara Kshettry.jpeg`; Item 2 = `/Users/rahiadministrator/Downloads/Ashley David.jpeg`; Item 3 = `/Users/rahiadministrator/Downloads/Ashlyn Takai.jpeg`. Fixtures only — image content is not asserted, only the upload + row, and enrich/ai_metadata output is NOT asserted (see Scope). (JPEGs, so the HEIC issue does not affect this test.)
- Storage: upload each photo to the item-photos bucket with a UUID filename (mirroring Give), and construct the public image_url exactly as the app does.

## Devices (3)

| Device | Session id | Base location |
|--------|-----------|---------------|
| A (Owner) | OWNER_A (generate a UUID) | 37.683, -121.799 |
| B | USER_B (generate a UUID) | 37.687, -121.802 |
| C | USER_C (generate a UUID) | 37.679, -121.795 |

Each device is one session id + one location. Different session id = different user; different coordinates = different place. The server only sees these two things.

## Distance bands (Find)

- Bands tested: **5 / 10 / 30 min only**. The 15-min band is NOT tested this round (simplification). The app still offers the 15-min band; this file does not remove it.
- Band computation: minutes ≈ haversine_km × 12 (walking ~5 km/h). 1° latitude ≈ 111 km.
- Finder reference for band assertions: A at 37.683, -121.799.
- Item coordinates (chosen to land in the bands from A's location):
  - Item 1 at 37.686, -121.799 → ~333 m → ~4 min → **5-min band**.
  - Item 2 at 37.689, -121.799 → ~666 m → ~8 min → **10-min band**.
  - Item 3 at 37.701, -121.799 → ~2.0 km → ~24 min → **30-min band**.
- How bands are verified: the API test asserts the items' stored approx_* coordinates, then runs the app's distance/band function in Node with those coordinates + the finder location and asserts the bands are 5/10/30. The visual band grouping in the UI is a device check (iPhone).

## Group 1 — Give (upload)

| Case | Actor | Action | Expected | How |
|------|-------|--------|----------|-----|
| G1 | A | Give Item 1 (Antara Kshettry.jpeg) at 37.686, -121.799 | Upload 200, insert 200/201; row AVAILABLE; owner_session_id = OWNER_A; approx 37.686/-121.799 (3-decimal) | API |
| G2 | B | Give Item 2 (Ashley David.jpeg) at 37.689, -121.799 | Upload 200, insert 200/201; AVAILABLE; owner = USER_B | API |
| G3 | C | Give Item 3 (Ashlyn Takai.jpeg) at 37.701, -121.799 | Upload 200, insert 200/201; AVAILABLE; owner = USER_C | API |

After G1–G3: items table = 3, all AVAILABLE.

## Group 2 — Find (by distance)

| Case | Actor | Action | Expected | How |
|------|-------|--------|----------|-----|
| F1 | A (finder at 37.683, -121.799) | Query Find (status AVAILABLE+CLAIMED) | All 3 items returned; Item 1 → 5-min band (~4 min), Item 2 → 10-min band (~8 min), Item 3 → 30-min band (~24 min) | API (coords + band function) |
| F2 | B | Query Find | All 3 items returned | API |
| F3 | C | Query Find | All 3 items returned | API |

## Group 3 — Claim & Unclaim & Want

Item 1 is owned by A. Item 2 is owned by B. Item 3 is owned by C.

| Case | Actor | Action | Expected | How |
|------|-------|--------|----------|-----|
| C1 | A | Claim Item 1 (own item) | 403 not_owner; item stays AVAILABLE | API |
| C2 | B | Claim Item 1 | 200 'claimed'; item CLAIMED; claimer = USER_B; claims = 1 | API |
| C3 | C | Claim Item 1 (already CLAIMED by B) | 200 'already_claimed'; still CLAIMED by B; claims still 1 | API |
| C4 | C | Want Item 1 (CLAIMED; C is neither owner nor claimer) | 200 'wanted'; wants count 1 | API |
| C5 | C | Want Item 1 again | 200 'already_wanted'; wants count still 1 | API |
| C6 | A | Want Item 1 (A is the owner) | Rejected (server must enforce, not just the UI hiding it). If the API accepts it, record as a gap to fix (same class as the owner-claim gap fixed by 007). | API |
| C7 | B | Want Item 1 (B is the claimer) | Rejected (same as C6). If accepted, record as a gap. | API |
| C8 | C | Want Item 2 (AVAILABLE, owned by B) | Rejected — Want is CLAIMED-only (invalid_status) | API |
| C9 | C | Unclaim Item 1 (claimed by B; C is not the claimer) | 403 not_claimer; item stays CLAIMED | API |
| C10 | B | Unclaim Item 1 (B is the claimer) | 200 'unclaimed'; item AVAILABLE again; claim row CANCELLED | API |
| C11 | B | Unclaim Item 1 again (now AVAILABLE) | 409 invalid_transition | API |
| C12 | C | Claim Item 1 (now AVAILABLE) | 200 'claimed'; item CLAIMED by C | API |

After Group 3: Item 1 CLAIMED by C; Item 2 AVAILABLE; Item 3 AVAILABLE. Claims = 2 rows (B's CANCELLED, C's CLAIMED). Wants = 1 row (C's want on Item 1).

## Group 5 — Claimed by You (label)

Execution order: runs after Group 3 and before Group 4 (it needs Item 1 CLAIMED). Numbered 5 because it is the fifth feature group added to this master file. Read-only — no state changes, so Group 4 is unaffected. The label is a display feature: the API test verifies the claimer data (L1); the device verifies the rendered text (L2–L4).

| Case | Actor | Action | Expected | How |
|------|-------|--------|----------|-----|
| L1 | (any) | Find data load for CLAIMED Item 1 | The claimer is available (claimer_session_id = USER_C for Item 1), so the label can be computed | API |
| L2 | C (claimer) | View Item 1 on Find grid + detail | Label "Claimed by You" | Device |
| L3 | A (owner, not claimer) | View Item 1 on Find grid + detail | Label "Claimed" | Device |
| L4 | B (third party, not claimer) | View Item 1 on Find grid + detail | Label "Claimed" | Device |

The same logic applies after any claim (e.g., if B had claimed it, B would see "Claimed by You").

## Group 6 — Me (personal counts)

The Me tab (bottom nav: Give | Me | Find) shows two sections. Counts only, no item lists. The counts are served by GET /api/me?session_id=<id> (one round trip, admin client server-side). Read-only — no state changes. This group spans two checkpoints, because the counts are state-dependent: Part A runs after Group 5 (before Group 4), Part B runs after Group 4.

- **My Given** (owner_session_id === my session): total given (my items that still exist; withdrawn items are deleted, so not counted), total claimed (my items currently CLAIMED), total picked up (my items PICKED_UP), total wanted (total Want rows across my items).
- **My Find** (owner_session_id !== my session): total I claimed (items currently CLAIMED where I am the claimer), total I picked up (items PICKED_UP where I was the claimer), total I wanted (Want rows where I am the wanter).

### Part A — after Group 5 (Item 1 CLAIMED by C, before Group 4)

| Case | Actor | Action | Expected (GET /api/me) | How |
|------|-------|--------|------------------------|-----|
| M1 | A | GET /api/me?session_id=OWNER_A | My Given: given 1, claimed 1, picked up 0, wanted 1. My Find: claimed 0, picked up 0, wanted 0. | API |
| M2 | B | GET /api/me?session_id=USER_B | My Given: given 1, claimed 0, picked up 0, wanted 0. My Find: claimed 0, picked up 0, wanted 0. | API |
| M3 | C | GET /api/me?session_id=USER_C | My Given: given 1, claimed 0, picked up 0, wanted 0. My Find: claimed 1, picked up 0, wanted 1. | API |

### Part B — after Group 4 (Item 1 PICKED_UP, Item 2 withdrawn)

| Case | Actor | Action | Expected (GET /api/me) | How |
|------|-------|--------|------------------------|-----|
| M4 | A | GET /api/me?session_id=OWNER_A | My Given: given 1, claimed 0, picked up 1, wanted 1. My Find: claimed 0, picked up 0, wanted 0. | API |
| M5 | B | GET /api/me?session_id=USER_B | My Given: given 0, claimed 0, picked up 0, wanted 0. My Find: claimed 0, picked up 0, wanted 0. | API |
| M6 | C | GET /api/me?session_id=USER_C | My Given: given 1, claimed 0, picked up 0, wanted 0. My Find: claimed 0, picked up 1, wanted 1. | API |
| M7 | (each device) | Open the Me tab on each device (after Part B) | The rendered counts match M4–M6 for that device. | Device |

## Group 7 — Me category click-through (filtered item view)

The Me tab's 7 count rows are tappable. Tapping one opens a filtered item list using the same item view/cards as Find (same photos, layout, badges, tap-to-detail), showing only that category's items. The list is served by GET /api/me/items?session_id=<id>&category=<key>. Category keys match the /api/me response fields. Read-only — no state changes. This group spans two checkpoints: Part A runs after Group 5 (before Group 4), Part B runs after Group 4.

- my_given_total → all my items (owner = me).
- my_given_claimed → my items, status CLAIMED.
- my_given_picked_up → my items, status PICKED_UP.
- my_given_wanted → my items with ≥1 Want (distinct items; each card shows its want count). Note: the Me count is total Want rows, so the list length (distinct items) can be less than the count when several people want the same item — expected, do not force them to match.
- my_find_claimed → items where I am the claimer and status CLAIMED.
- my_find_picked_up → items where I was the claimer and status PICKED_UP.
- my_find_wanted → items where I am the wanter.

### Part A — after Group 5 (Item 1 CLAIMED by C, before Group 4)

| Case | Actor | Action | Expected | How |
|------|-------|--------|----------|-----|
| V1 | A | GET /api/me/items?session_id=OWNER_A&category=my_given_claimed | [Item 1] | API |
| V2 | C | GET /api/me/items?session_id=USER_C&category=my_find_claimed | [Item 1] | API |
| V3 | A | GET /api/me/items?session_id=OWNER_A&category=my_given_total | [Item 1] | API |
| V4 | C | GET /api/me/items?session_id=USER_C&category=my_find_wanted | [Item 1] | API |
| V5 | A | GET /api/me/items?session_id=OWNER_A&category=my_given_wanted | [Item 1] (want count 1) | API |

### Part B — after Group 4 (Item 1 PICKED_UP, Item 2 withdrawn)

| Case | Actor | Action | Expected | How |
|------|-------|--------|----------|-----|
| V6 | A | GET /api/me/items?session_id=OWNER_A&category=my_given_picked_up | [Item 1] | API |
| V7 | C | GET /api/me/items?session_id=USER_C&category=my_find_picked_up | [Item 1] | API |
| V8 | C | GET /api/me/items?session_id=USER_C&category=my_given_total | [Item 3] | API |
| V9 | B | GET /api/me/items?session_id=USER_B&category=my_given_total | [] (Item 2 withdrawn/deleted) | API |
| V10 | A | GET /api/me/items?session_id=OWNER_A&category=my_find_claimed | [] (Item 1 is PICKED_UP, not CLAIMED) | API |
| V11 | (each device) | Tap the Me categories on device (after Part B) | On C, "Total I picked up" shows Item 1 and "Total given" shows Item 3. On A, "Total picked up" (My Given) shows Item 1. Same Find card view. | Device |

## Group 4 — Withdraw

| Case | Actor | Action | Expected | How |
|------|-------|--------|----------|-----|
| W1 | B | Withdraw Item 2 (owned by B, AVAILABLE) | 200 'withdrawn'; item row deleted; photo deleted; Find no longer returns Item 2 | API |
| W2 | A | Withdraw Item 1 (owned by A, CLAIMED by C) | 409 invalid_transition; item stays CLAIMED. **UI:** a hint message appears ("This item is already claimed — you can't withdraw it.") and the status refreshes so the button becomes "Mark as picked up". | API + Device |
| W3 | B | Withdraw Item 3 (owned by C — given/uploaded by someone else) | 403 not_owner; Item 3 stays AVAILABLE (verify by reading the row after the 403 — the failed withdraw must not change it) | API |
| W4 | A, B, C | Query Find (each device) | Item 2 is gone; Item 1 (CLAIMED) still visible; Item 3 (AVAILABLE) visible | API |
| W5 | C | Claim Item 2 (withdrawn/deleted by B in W1) | 404 not_found (a withdrawn item cannot be claimed) | API |
| W6 | A | Mark Item 1 picked up (owned by A, CLAIMED by C) | 200 'picked_up'; item PICKED_UP; Find returns only Item 3 | API |

## Final counts (after all groups)

- items table: 2 rows (Item 1 PICKED_UP, Item 3 AVAILABLE; Item 2 deleted by withdraw).
- claims table: 2 rows (B's CANCELLED, C's CLAIMED).
- wants table: 1 row (C's want on Item 1).
- Find (any device): returns 1 item (Item 3, AVAILABLE). Item 1 is PICKED_UP (dropped), Item 2 is deleted (gone).

## Notes for the executor

- The withdraw hint (W2) is a UI fix that must be implemented in app/page.js before W2 can fully pass: on a 409 invalid_transition from the withdraw route, show the hint message and refresh the item status. The API part (409) is testable by curl; the hint itself is verified on device.
- The Want-by-owner/claimer cases (C6, C7) expect server-side rejection. If the want_item function does not enforce this, record it as a gap (do not silently pass it) — the fix is the same pattern as migration 007 (add the check to the function + route).
- Out of scope: the vision model. Do not assert ai_metadata or enrich output in any case. If enrich runs and populates ai_metadata, that is fine; if it does not, that is also fine. A case fails only on the use-case logic (status, permission, count, band).
- Group 5 (Claimed by You) is read-only and runs after Group 3, before Group 4. L1 is API (claimer data); L2–L4 are device checks (rendered label text).
- Group 6 (Me) is read-only and spans two checkpoints: Part A (M1–M3) runs after Group 5, before Group 4; Part B (M4–M6) runs after Group 4. M7 is a device check (rendered counts).
- Group 7 (Me click-through) is read-only and spans two checkpoints: Part A (V1–V5) runs after Group 5, before Group 4; Part B (V6–V10) runs after Group 4. V11 is a device check (tapping shows the right items). For my_given_wanted, the list is distinct items with ≥1 Want; its length can be less than the Me count (total Want rows) — expected.
- Save the test script (e.g. scripts/api-test-3device.sh) and the run output (append to docs/api-test-log.md). Report PASS/FAIL per case id.
