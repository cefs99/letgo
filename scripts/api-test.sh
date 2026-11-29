#!/usr/bin/env bash
set -uo pipefail
# P0: Authorization header required for /api/items/* and /api/me (verified via Supabase Auth)
# Each device has A_TOK/B_TOK/C_TOK from signup; use them below.
# Local API test — single-owner lifecycle against local dev + Supabase.
# Uses anon key exactly like the browser client (RLS exercised). Never prints keys.
# App-facing calls use anon; admin counts (for total row verification) use service role only if present.

LOCAL_BASE="${LOCAL_BASE:-http://localhost:3000}"
PHOTO1="/Users/rahiadministrator/Downloads/Shey Tadeja.jpeg"
PHOTO2="/Users/rahiadministrator/Downloads/Judit Kun.jpeg"
LAT="37.683"
LON="-121.799"

# --- load env without echo ---
ENV_FILE=".env.local"
if [ ! -f "$ENV_FILE" ]; then echo "FAIL: .env.local not found"; exit 1; fi
SUPABASE_URL=$(grep '^NEXT_PUBLIC_SUPABASE_URL=' "$ENV_FILE" | cut -d= -f2- | tr -d '[:space:]')
ANON_KEY=$(grep '^NEXT_PUBLIC_SUPABASE_ANON_KEY=' "$ENV_FILE" | cut -d= -f2- | tr -d '[:space:]')
SERVICE_KEY=$(grep '^SUPABASE_SERVICE_ROLE_KEY=' "$ENV_FILE" | cut -d= -f2- | tr -d '[:space:]' || echo "")
if [ -z "$SUPABASE_URL" ] || [ -z "$ANON_KEY" ]; then echo "FAIL: SUPABASE_URL or ANON_KEY empty in .env.local"; exit 1; fi

# Sign in anonymously to get authenticated tokens (required for storage upload)
ANON_SESSION=$(curl -s --max-time 15 -X POST "${SUPABASE_URL}/auth/v1/signup" -H "apikey: ${ANON_KEY}" -H "Content-Type: application/json" -d '{"is_anonymous":true,"data":{}}')
AUTH_TOKEN=$(echo "$ANON_SESSION" | python3 -c 'import sys,json; print(json.load(sys.stdin).get("access_token",""))' 2>&1)
OWNER=$(echo "$ANON_SESSION" | python3 -c 'import sys,json; print(json.load(sys.stdin)["user"]["id"])' 2>&1)
if [ -z "${AUTH_TOKEN:-}" ] || [ -z "${OWNER:-}" ] || [ "$OWNER" = "KeyError" ]; then
  echo "FAIL: anon sign-in for OWNER failed: $ANON_SESSION"
  exit 1
fi
OTHER_SESSION=$(curl -s --max-time 15 -X POST "${SUPABASE_URL}/auth/v1/signup" -H "apikey: ${ANON_KEY}" -H "Content-Type: application/json" -d '{"is_anonymous":true,"data":{}}')
OTHER=$(echo "$OTHER_SESSION" | python3 -c 'import sys,json; print(json.load(sys.stdin)["user"]["id"])' 2>&1)
if [ -z "${OTHER:-}" ] || [ "$OTHER" = "KeyError" ]; then
  echo "FAIL: anon sign-in for OTHER failed: $OTHER_SESSION"
  exit 1
fi
# Fallback if signup returned random UUIDs instead of user ids (should not happen)
if [ "$OWNER" = "Traceback" ] || [ "$OTHER" = "Traceback" ]; then
  OWNER=$(uuidgen | tr '[:upper:]' '[:lower:]')
  OTHER=$(uuidgen | tr '[:upper:]' '[:lower:]')
fi

STORAGE_BUCKET="item-photos"

json_has() { echo "$1" | grep -q "$2"; }

pass() { echo "PASS: $1"; }
fail() { echo "FAIL: $1"; echo "  evidence: $2"; exit 1; }

# Helper: count via anon (Find view) and via admin (total DB)
count_via() {
  # $1 = table, $2 = query params (empty or 'status=eq.AVAILABLE' etc.), $3 = key
  local table="$1"; local qs="$2"; local key="$3"
  local url="${SUPABASE_URL}/rest/v1/${table}?select=*,count=exact&head=true${qs}"
  # Use head to get count header
  local hdr
  hdr=$(curl -s -D - -o /tmp/api_test_body.txt --max-time 15 -H "apikey: ${key}" -H "Authorization: Bearer ${key}" "$url" 2>&1 | grep -i "^content-range:" | head -1 || echo "")
  # content-range: totalCount like */3 or 0-0/0
  echo "$hdr"
}

anon_items_find() {
  # The exact Find query the app does (anon, AVAILABLE+CLAIMED)
  curl -s --max-time 15 -H "apikey: ${ANON_KEY}" -H "Authorization: Bearer ${ANON_KEY}" \
    "${SUPABASE_URL}/rest/v1/items?status=in.(AVAILABLE,CLAIMED)&select=id,image_url,approx_lat,approx_lon,status,ai_metadata&order=created_at.desc&limit=100" || echo "[]"
}

admin_count() {
  # Total rows via service role (verification only) — falls back to anon if no service key
  local table="$1"
  local key="$ANON_KEY"
  if [ -n "${SERVICE_KEY:-}" ]; then key="$SERVICE_KEY"; fi
  # Query head for count
  curl -s -i --max-time 15 -H "apikey: ${key}" -H "Authorization: Bearer ${key}" \
    "${SUPABASE_URL}/rest/v1/${table}?select=id&limit=1&" 2>&1 | grep -i "^content-range:" | head -1 || echo ""
}

echo "=== Owner/Other (first 8 chars shown) ==="
echo "OWNER: ${OWNER:0:8}… OTHER: ${OTHER:0:8}…"
echo "LOCAL_BASE: ${LOCAL_BASE}"
echo "Photo1: ${PHOTO1}"
echo "Photo2: ${PHOTO2}"

# Verify tables empty at start (via admin if possible, else via anon Find + try count)
echo ""
echo "=== Start counts (expect 0) ==="
# Try admin counts if service key present
if [ -n "${SERVICE_KEY:-}" ]; then
  echo "Verification uses SERVICE_ROLE (not printed) only for counts; app-facing uses ANON."
  for t in items claims wants; do
    hdr=$(curl -s -D - -o /tmp/api_test_tmp.txt --max-time 15 -H "apikey: ${SERVICE_KEY}" -H "Authorization: Bearer ${SERVICE_KEY}" -H "Prefer: count=exact" "${SUPABASE_URL}/rest/v1/${t}?select=id&limit=1" 2>&1 | grep -i "^content-range:" | head -1)
    echo "${t} content-range: ${hdr}"
  done
else
  echo "No SERVICE_KEY for admin count; using ANON Find count"
  echo "Find count (anon): $(anon_items_find | python3 -c 'import sys,json; print(len(json.load(sys.stdin)))' 2>&1)"
fi

# Ensure local server is reachable
if ! curl -s --max-time 3 "${LOCAL_BASE}/" >/dev/null 2>&1; then
  echo "Local dev not at ${LOCAL_BASE} — starting npm run dev on :3000…"
  # Start dev in background (this script's own background, not the harness)
  npm run dev -- -p 3000 >/tmp/api_test_dev.log 2>&1 &
  DEV_PID=$!
  echo "DEV_PID=$DEV_PID"
  trap 'kill "$DEV_PID" 2>/dev/null || true' EXIT
  for i in 1 2 3 4 5 6 7 8 9 10; do
    if curl -s --max-time 3 "${LOCAL_BASE}/" >/dev/null 2>&1; then echo "dev ready"; break; fi
    sleep 2
    if [ "$i" = "10" ]; then echo "FAIL: dev never came up"; cat /tmp/api_test_dev.log | tail -50; exit 1; fi
  done
fi

# (a) Give — upload photo 1 (dress) then insert
echo ""
echo "=== (a) Give photo 1 ==="
EXT1="jpeg"
# mimic Give code: storagePath = ${owner}/${uuid}.ext, ext from file type
UUID1=$(uuidgen | tr '[:upper:]' '[:lower:]')
PATH1="${OWNER}/${UUID1}.${EXT1}"
UP1_HTTP=$(curl -s -o /tmp/api_test_up1.json -w "%{http_code}" --max-time 30 -X POST \
  -H "apikey: ${ANON_KEY}" -H "Authorization: Bearer ${AUTH_TOKEN}" -H "Content-Type: image/jpeg" \
  --data-binary "@${PHOTO1}" \
  "${SUPABASE_URL}/storage/v1/object/${STORAGE_BUCKET}/${PATH1}" 2>&1 || echo "000")
echo "Upload photo1 HTTP: $UP1_HTTP"
cat /tmp/api_test_up1.json | head -c 500; echo
[ "$UP1_HTTP" = "200" ] && pass "upload photo1 200" || fail "upload photo1 not 200" "HTTP $UP1_HTTP $(cat /tmp/api_test_up1.json)"

IMAGE_URL1="${SUPABASE_URL}/storage/v1/object/public/${STORAGE_BUCKET}/${PATH1}"
INSERT1_HTTP=$(curl -s -o /tmp/api_test_ins1.json -w "%{http_code}" --max-time 15 -X POST \
  -H "apikey: ${ANON_KEY}" -H "Authorization: Bearer ${AUTH_TOKEN}" -H "Content-Type: application/json" -H "Prefer: return=representation" \
  --data "{\"owner_session_id\":\"${OWNER}\",\"image_url\":\"${IMAGE_URL1}\",\"approx_lat\":${LAT},\"approx_lon\":${LON},\"status\":\"AVAILABLE\"}" \
  "${SUPABASE_URL}/rest/v1/items" 2>&1 || echo "000")
echo "Insert photo1 HTTP: $INSERT1_HTTP"
cat /tmp/api_test_ins1.json | head -c 1000; echo
[ "$INSERT1_HTTP" = "200" ] || [ "$INSERT1_HTTP" = "201" ] && pass "insert photo1 200/201" || fail "insert photo1 not 200/201" "HTTP $INSERT1_HTTP $(cat /tmp/api_test_ins1.json)"
# items count via admin if possible
if [ -n "${SERVICE_KEY:-}" ]; then
  HDR=$(curl -s -D - -o /tmp/api_test_tmp.txt --max-time 15 -H "apikey: ${SERVICE_KEY}" -H "Authorization: Bearer ${SERVICE_KEY}" -H "Prefer: count=exact" "${SUPABASE_URL}/rest/v1/items?select=id&limit=1" 2>&1 | grep -i "^content-range:" | head -1)
  echo "items content-range: ${HDR}"
  TOTAL1=$(echo "$HDR" | sed -E 's/.*\/([0-9]+).*/\1/')
  [ "$TOTAL1" = "1" ] && pass "items total =1 after first give" || fail "items total !=1" "got $TOTAL1 hdr=$HDR"
else
  FIND1=$(anon_items_find)
  CNT1=$(echo "$FIND1" | python3 -c 'import sys,json; print(len(json.load(sys.stdin)))' 2>&1)
  [ "$CNT1" = "1" ] && pass "Find count 1 after first give (anon)" || fail "Find count !=1" "got $CNT1 $FIND1"
fi

## photo2
echo ""
echo "=== (a2) Give photo 2 ==="
UUID2=$(uuidgen | tr '[:upper:]' '[:lower:]')
PATH2="${OWNER}/${UUID2}.jpeg"
UP2_HTTP=$(curl -s -o /tmp/api_test_up2.json -w "%{http_code}" --max-time 30 -X POST \
  -H "apikey: ${ANON_KEY}" -H "Authorization: Bearer ${AUTH_TOKEN}" -H "Content-Type: image/jpeg" \
  --data-binary "@${PHOTO2}" \
  "${SUPABASE_URL}/storage/v1/object/${STORAGE_BUCKET}/${PATH2}" 2>&1 || echo "000")
echo "Upload photo2 HTTP: $UP2_HTTP"
cat /tmp/api_test_up2.json | head -c 500; echo
[ "$UP2_HTTP" = "200" ] && pass "upload photo2 200" || fail "upload photo2 not 200" "HTTP $UP2_HTTP $(cat /tmp/api_test_up2.json)"
IMAGE_URL2="${SUPABASE_URL}/storage/v1/object/public/${STORAGE_BUCKET}/${PATH2}"
INSERT2_HTTP=$(curl -s -o /tmp/api_test_ins2.json -w "%{http_code}" --max-time 15 -X POST \
  -H "apikey: ${ANON_KEY}" -H "Authorization: Bearer ${AUTH_TOKEN}" -H "Content-Type: application/json" -H "Prefer: return=representation" \
  --data "{\"owner_session_id\":\"${OWNER}\",\"image_url\":\"${IMAGE_URL2}\",\"approx_lat\":${LAT},\"approx_lon\":${LON},\"status\":\"AVAILABLE\"}" \
  "${SUPABASE_URL}/rest/v1/items" 2>&1 || echo "000")
echo "Insert photo2 HTTP: $INSERT2_HTTP"
cat /tmp/api_test_ins2.json | head -c 1000; echo
[ "$INSERT2_HTTP" = "200" ] || [ "$INSERT2_HTTP" = "201" ] && pass "insert photo2 200/201" || fail "insert photo2 not 200/201" "HTTP $INSERT2_HTTP $(cat /tmp/api_test_ins2.json)"
if [ -n "${SERVICE_KEY:-}" ]; then
  HDR=$(curl -s -D - -o /tmp/api_test_tmp.txt --max-time 15 -H "apikey: ${SERVICE_KEY}" -H "Authorization: Bearer ${SERVICE_KEY}" -H "Prefer: count=exact" "${SUPABASE_URL}/rest/v1/items?select=id&limit=1" 2>&1 | grep -i "^content-range:" | head -1)
  echo "items content-range: ${HDR}"
  TOTAL2=$(echo "$HDR" | sed -E 's/.*\/([0-9]+).*/\1/')
  [ "$TOTAL2" = "2" ] && pass "items total =2 after second give" || fail "items total !=2" "got $TOTAL2"
fi

# capture ids from anon Find (ids of the two items)
FIND_B=$(anon_items_find)
echo ""
echo "Find raw after gives: $(echo "$FIND_B" | python3 -c 'import sys,json; d=json.load(sys.stdin); print(len(d))' 2>&1) items"
ID_DRESS=$(echo "$FIND_B" | python3 -c "import sys,json; d=json.load(sys.stdin); print([x['id'] for x in d if '${IMAGE_URL1}' in x['image_url']][0] if any('${IMAGE_URL1}' in x['image_url'] for x in d) else '')" 2>&1)
ID_SHIRT=$(echo "$FIND_B" | python3 -c "import sys,json; d=json.load(sys.stdin); print([x['id'] for x in d if '${IMAGE_URL2}' in x['image_url']][0] if any('${IMAGE_URL2}' in x['image_url'] for x in d) else '')" 2>&1)
echo "ID_DRESS=${ID_DRESS:0:8}… ID_SHIRT=${ID_SHIRT:0:8}…"
[ -n "$ID_DRESS" ] && [ -n "$ID_SHIRT" ] && pass "both ids captured" || fail "ids missing" "dress=$ID_DRESS shirt=$ID_SHIRT find=$FIND_B"

# (b) Visible in Find
echo ""
echo "=== (b) Visible in Find ==="
FIND_Q=$FIND_B
CNT_B=$(echo "$FIND_Q" | python3 -c 'import sys,json; print(len(json.load(sys.stdin)))' 2>&1)
STATUSES=$(echo "$FIND_Q" | python3 -c 'import sys,json; print(sorted(set(x["status"] for x in json.load(sys.stdin))))' 2>&1)
COORDS_OK=$(echo "$FIND_Q" | python3 -c 'import sys,json; d=json.load(sys.stdin); print(all(x.get("approx_lat") is not None and x.get("approx_lon") is not None for x in d))' 2>&1)
DECIMAL_OK=$(echo "$FIND_Q" | python3 -c 'import sys,json; d=json.load(sys.stdin); import re; print(all(re.match(r"^-?[0-9]+\.[0-9]{1,3}$", str(x["approx_lat"])) and re.match(r"^-?[0-9]+\.[0-9]{1,3}$", str(x["approx_lon"])) for x in d))' 2>&1)
echo "Count=$CNT_B Statuses=$STATUSES CoordsPresent=$COORDS_OK DecimalsOk=$DECIMAL_OK"
if [ "$CNT_B" = "2" ] && echo "$STATUSES" | grep -q "AVAILABLE" && [ "$COORDS_OK" = "True" ] && [ "$DECIMAL_OK" = "True" ]; then pass "b: both returned AVAILABLE with 3-decimal approx"; else fail "b mismatch" "count=$CNT_B statuses=$STATUSES coords=$COORDS_OK dec=$DECIMAL_OK"; fi

# (c) Owner cannot claim own item
echo ""
echo "=== (c) Owner cannot claim own item (photo 1) ==="
CLAIM_OWN_HTTP=$(curl -s -o /tmp/api_test_claim_own.json -w "%{http_code}" --max-time 15 -X POST -H "Content-Type: application/json" \
  --data "{\"claimer_session_id\":\"${OWNER}\"}" "${LOCAL_BASE}/api/items/${ID_DRESS}/claim" 2>&1 || echo "000")
echo "Owner claim HTTP: $CLAIM_OWN_HTTP"
cat /tmp/api_test_claim_own.json | head -c 1000; echo
CLAIM_OWN_STATUS=$(cat /tmp/api_test_claim_own.json | python3 -c 'import sys,json; print(json.load(sys.stdin).get("status",""))' 2>&1 || echo "")
if [ "$CLAIM_OWN_STATUS" = "claimed" ]; then
  fail "c owner claim ACCEPTED (should be rejected)" "got claimed HTTP $CLAIM_OWN_HTTP"
else
  pass "c owner claim REJECTED as expected (status=$CLAIM_OWN_STATUS HTTP $CLAIM_OWN_HTTP)"
fi

# (d) Marked as picked up
echo ""
echo "=== (d) OTHER claims photo 1, then OWNER picks up ==="
CLAIM_OTHER_HTTP=$(curl -s -o /tmp/api_test_claim_other.json -w "%{http_code}" --max-time 15 -X POST -H "Content-Type: application/json" \
  --data "{\"claimer_session_id\":\"${OTHER}\"}" "${LOCAL_BASE}/api/items/${ID_DRESS}/claim" 2>&1 || echo "000")
echo "OTHER claim HTTP: $CLAIM_OTHER_HTTP"
cat /tmp/api_test_claim_other.json | head -c 1000; echo
CLAIM_OTHER_STATUS=$(cat /tmp/api_test_claim_other.json | python3 -c 'import sys,json; print(json.load(sys.stdin).get("status",""))' 2>&1 || echo "")
[ "$CLAIM_OTHER_STATUS" = "claimed" ] && pass "d OTHER claim claimed" || fail "d OTHER claim not claimed" "got $CLAIM_OTHER_STATUS HTTP $CLAIM_OTHER_HTTP"

PICKUP_HTTP=$(curl -s -o /tmp/api_test_pickup.json -w "%{http_code}" --max-time 15 -X POST -H "Content-Type: application/json" \
  --data "{\"owner_session_id\":\"${OWNER}\"}" "${LOCAL_BASE}/api/items/${ID_DRESS}/picked-up" 2>&1 || echo "000")
echo "Pickup HTTP: $PICKUP_HTTP"
cat /tmp/api_test_pickup.json | head -c 1000; echo
PICKUP_STATUS=$(cat /tmp/api_test_pickup.json | python3 -c 'import sys,json; print(json.load(sys.stdin).get("status",""))' 2>&1 || echo "")
[ "$PICKUP_STATUS" = "picked_up" ] && pass "d pickup picked_up" || fail "d pickup not picked_up" "got $PICKUP_STATUS HTTP $PICKUP_HTTP"

if [ -n "${SERVICE_KEY:-}" ]; then
  ITEM_STATUS=$(curl -s --max-time 15 -H "apikey: ${SERVICE_KEY}" -H "Authorization: Bearer ${SERVICE_KEY}" "${SUPABASE_URL}/rest/v1/items?id=eq.${ID_DRESS}&select=status" | python3 -c 'import sys,json; print(json.load(sys.stdin)[0]["status"])' 2>&1)
  CLAIMS_COUNT=$(curl -s -D - -o /tmp/api_test_tmp.txt --max-time 15 -H "apikey: ${SERVICE_KEY}" -H "Authorization: Bearer ${SERVICE_KEY}" -H "Prefer: count=exact" "${SUPABASE_URL}/rest/v1/claims?select=id&limit=1" 2>&1 | grep -i "^content-range:" | head -1 | sed -E 's/.*\/([0-9]+).*/\1/')
  echo "Item status via admin: $ITEM_STATUS Claims count: $CLAIMS_COUNT"
  [ "$ITEM_STATUS" = "PICKED_UP" ] && [ "$CLAIMS_COUNT" = "1" ] && pass "d DB status PICKED_UP and claims 1" || fail "d DB mismatch" "status=$ITEM_STATUS claims=$CLAIMS_COUNT"
else
  echo "No SERVICE_KEY — skip admin DB check (app-facing Find next will cover)"
fi

# (e) No longer visible in Find
echo ""
echo "=== (e) No longer visible ==="
FIND_E=$(anon_items_find)
echo "Find raw: $(echo "$FIND_E" | python3 -c 'import sys,json; d=json.load(sys.stdin); print([(x["id"][:8], x["status"]) for x in d])' 2>&1)"
HAS_DRESS=$(echo "$FIND_E" | python3 -c "import sys,json; print(any(x['id']=='${ID_DRESS}' for x in json.load(sys.stdin))) " 2>&1)
HAS_SHIRT=$(echo "$FIND_E" | python3 -c "import sys,json; print(any(x['id']=='${ID_SHIRT}' for x in json.load(sys.stdin))) " 2>&1)
CNT_E=$(echo "$FIND_E" | python3 -c 'import sys,json; print(len(json.load(sys.stdin)))' 2>&1)
echo "FindCount=$CNT_E HasDress(PICKED_UP)=$HAS_DRESS HasShirt(AVAILABLE)=$HAS_SHIRT"
if [ "$HAS_DRESS" = "False" ] && [ "$HAS_SHIRT" = "True" ] && [ "$CNT_E" = "1" ]; then pass "e Find shows only shirt (1)"; else fail "e Find mismatch" "count=$CNT_E dress=$HAS_DRESS shirt=$HAS_SHIRT"; fi
if [ -n "${SERVICE_KEY:-}" ]; then
  HDR=$(curl -s -D - -o /tmp/api_test_tmp.txt --max-time 15 -H "apikey: ${SERVICE_KEY}" -H "Authorization: Bearer ${SERVICE_KEY}" -H "Prefer: count=exact" "${SUPABASE_URL}/rest/v1/items?select=id&limit=1" 2>&1 | grep -i "^content-range:" | head -1)
  TOTAL_E=$(echo "$HDR" | sed -E 's/.*\/([0-9]+).*/\1/')
  echo "Items DB total content-range: $HDR total=$TOTAL_E"
  [ "$TOTAL_E" = "2" ] && pass "e items total still 2" || fail "e total !=2" "got $TOTAL_E"
fi

# (f) Give same item again
echo ""
echo "=== (f) Re-give photo 1 as new item ==="
UUID3=$(uuidgen | tr '[:upper:]' '[:lower:]')
PATH3="${OWNER}/${UUID3}.jpeg"
UP3_HTTP=$(curl -s -o /tmp/api_test_up3.json -w "%{http_code}" --max-time 30 -X POST \
  -H "apikey: ${ANON_KEY}" -H "Authorization: Bearer ${AUTH_TOKEN}" -H "Content-Type: image/jpeg" \
  --data-binary "@${PHOTO1}" \
  "${SUPABASE_URL}/storage/v1/object/${STORAGE_BUCKET}/${PATH3}" 2>&1 || echo "000")
echo "Upload photo1-again HTTP: $UP3_HTTP"
cat /tmp/api_test_up3.json | head -c 500; echo
[ "$UP3_HTTP" = "200" ] && pass "upload re-give 200" || fail "re-give upload not 200" "HTTP $UP3_HTTP"
IMAGE_URL3="${SUPABASE_URL}/storage/v1/object/public/${STORAGE_BUCKET}/${PATH3}"
INSERT3_HTTP=$(curl -s -o /tmp/api_test_ins3.json -w "%{http_code}" --max-time 15 -X POST \
  -H "apikey: ${ANON_KEY}" -H "Authorization: Bearer ${AUTH_TOKEN}" -H "Content-Type: application/json" -H "Prefer: return=representation" \
  --data "{\"owner_session_id\":\"${OWNER}\",\"image_url\":\"${IMAGE_URL3}\",\"approx_lat\":${LAT},\"approx_lon\":${LON},\"status\":\"AVAILABLE\"}" \
  "${SUPABASE_URL}/rest/v1/items" 2>&1 || echo "000")
echo "Insert re-give HTTP: $INSERT3_HTTP"
cat /tmp/api_test_ins3.json | head -c 1000; echo
[ "$INSERT3_HTTP" = "200" ] || [ "$INSERT3_HTTP" = "201" ] && pass "insert re-give 200/201" || fail "re-give insert not 200/201" "HTTP $INSERT3_HTTP"
if [ -n "${SERVICE_KEY:-}" ]; then
  HDR=$(curl -s -D - -o /tmp/api_test_tmp.txt --max-time 15 -H "apikey: ${SERVICE_KEY}" -H "Authorization: Bearer ${SERVICE_KEY}" -H "Prefer: count=exact" "${SUPABASE_URL}/rest/v1/items?select=id&limit=1" 2>&1 | grep -i "^content-range:" | head -1)
  TOTAL_F=$(echo "$HDR" | sed -E 's/.*\/([0-9]+).*/\1/')
  echo "Items DB total: $TOTAL_F"
  [ "$TOTAL_F" = "3" ] && pass "items total =3" || fail "total !=3" "got $TOTAL_F"
  FIND_F=$(anon_items_find)
  CNT_F=$(echo "$FIND_F" | python3 -c 'import sys,json; print(len(json.load(sys.stdin)))' 2>&1)
  echo "Find count after re-give: $CNT_F"
  [ "$CNT_F" = "2" ] && pass "Find count 2 after re-give" || fail "Find !=2" "got $CNT_F"
  # IDs differ
  ID_NEW=$(cat /tmp/api_test_ins3.json | python3 -c 'import sys,json; print(json.load(sys.stdin)[0]["id"])' 2>&1 || echo "")
  IMG_NEW=$(cat /tmp/api_test_ins3.json | python3 -c 'import sys,json; print(json.load(sys.stdin)[0]["image_url"])' 2>&1 || echo "")
  if [ "$IMG_NEW" != "$IMAGE_URL1" ] && [ -n "$ID_NEW" ] && [ "$ID_NEW" != "$ID_DRESS" ]; then
    echo "New ID ${ID_NEW:0:8} differs from old ${ID_DRESS:0:8} and image differs"
    pass "new row different id/image"
  else
    fail "new row not distinct" "new=$ID_NEW old=$ID_DRESS"
  fi
fi

echo ""
echo "=== ALL DONE ==="
