#!/usr/bin/env bash
set -uo pipefail
# P0: Authorization header required for /api/items/* and /api/me (verified via Supabase Auth)
# Each device has A_TOK/B_TOK/C_TOK from signup; use them below.
LOCAL_BASE="${LOCAL_BASE:-http://localhost:3000}"
PHOTO="/Users/rahiadministrator/Downloads/Shey Tadeja.jpeg"
# Distinct nearby coords per device (all ~100m from owner, within Find bands)
LAT_OWNER="37.683"; LON_OWNER="-121.799"
LAT_D2="37.687"; LON_D2="-121.802"
LAT_D3="37.679"; LON_D3="-121.795"
STORAGE_BUCKET="item-photos"
ENV_FILE=".env.local"
SUPABASE_URL=$(grep '^NEXT_PUBLIC_SUPABASE_URL=' "$ENV_FILE" | cut -d= -f2- | tr -d '[:space:]')
ANON_KEY=$(grep '^NEXT_PUBLIC_SUPABASE_ANON_KEY=' "$ENV_FILE" | cut -d= -f2- | tr -d '[:space:]')
SERVICE_KEY=$(grep '^SUPABASE_SERVICE_ROLE_KEY=' "$ENV_FILE" | cut -d= -f2- | tr -d '[:space:]' || echo "")

signup() { curl -s --max-time 15 -X POST "${SUPABASE_URL}/auth/v1/signup" -H "apikey: ${ANON_KEY}" -H "Content-Type: application/json" -d '{"is_anonymous":true,"data":{}}'; }
S1=$(signup); OWNER=$(echo "$S1" | python3 -c 'import sys,json; print(json.load(sys.stdin)["user"]["id"])'); TOKEN1=$(echo "$S1" | python3 -c 'import sys,json; print(json.load(sys.stdin)["access_token"])')
S2=$(signup); D2=$(echo "$S2" | python3 -c 'import sys,json; print(json.load(sys.stdin)["user"]["id"])'); TOKEN2=$(echo "$S2" | python3 -c 'import sys,json; print(json.load(sys.stdin)["access_token"])')
S3=$(signup); D3=$(echo "$S3" | python3 -c 'import sys,json; print(json.load(sys.stdin)["user"]["id"])'); TOKEN3=$(echo "$S3" | python3 -c 'import sys,json; print(json.load(sys.stdin)["access_token"])')

pass() { echo "PASS: $1"; }
fail() { echo "FAIL: $1"; echo "  evidence: $2"; exit 1; }

echo "=== Owner/Devices (distinct ids) ==="
echo "D1(OWNER): ${OWNER:0:8}… D2: ${D2:0:8}… D3: ${D3:0:8}…"
echo "Coords: D1 ${LAT_OWNER}/${LON_OWNER} D2 ${LAT_D2}/${LON_D2} D3 ${LAT_D3}/${LON_D3}"

# Clear all (use service role)
if [ -n "${SERVICE_KEY:-}" ]; then
  python3 <<PY
import urllib.request
url="${SUPABASE_URL}"; sk="${SERVICE_KEY}"
for tbl, qs in [("claims","?item_id=not.is.null"),("items","?status=in.(AVAILABLE,CLAIMED,PICKED_UP)")]:
  req=urllib.request.Request(url+"/rest/v1/"+tbl+qs, method="DELETE")
  req.add_header("apikey", sk); req.add_header("Authorization", f"Bearer {sk}"); req.add_header("Content-Type","application/json")
  import urllib.error
  try:
    with urllib.request.urlopen(req) as r: print(r.status)
  except Exception as e: print("del",e)
PY
fi
# Verify 0
if [ -n "${SERVICE_KEY:-}" ]; then
  for t in items claims wants; do
    hdr=$(curl -s -D - -o /tmp/multi_tmp.txt --max-time 15 -H "apikey: ${SERVICE_KEY}" -H "Authorization: Bearer ${SERVICE_KEY}" -H "Prefer: count=exact" "${SUPABASE_URL}/rest/v1/${t}?select=id&limit=1" 2>&1 | grep -i "^content-range:" | head -1)
    echo "$t $hdr"
  done
fi

echo ""
echo "=== (g1) Device1 gives Item 1 ==="
UUID1=$(uuidgen | tr '[:upper:]' '[:lower:]')
PATH1="${OWNER}/${UUID1}.jpeg"
UP1_HTTP=$(curl -s -o /tmp/multi_up.json -w "%{http_code}" --max-time 30 -X POST -H "apikey: ${ANON_KEY}" -H "Authorization: Bearer ${TOKEN1}" -H "Content-Type: image/jpeg" --data-binary "@${PHOTO}" "${SUPABASE_URL}/storage/v1/object/${STORAGE_BUCKET}/${PATH1}")
echo "Upload HTTP $UP1_HTTP"; cat /tmp/multi_up.json | head -c 400; echo
UP1_HTTP_HAS=$(cat /tmp/multi_up.json | python3 -c 'import sys,json; print(json.load(sys.stdin).get("Key",""))' 2>&1)
[ "$UP1_HTTP" = "200" ] && pass "g1 upload 200" || fail "g1 upload" "HTTP $UP1_HTTP $(cat /tmp/multi_up.json)"
IMAGE_URL1="${SUPABASE_URL}/storage/v1/object/public/${STORAGE_BUCKET}/${PATH1}"
INSERT1_HTTP=$(curl -s -o /tmp/multi_ins1.json -w "%{http_code}" --max-time 15 -X POST -H "apikey: ${ANON_KEY}" -H "Authorization: Bearer ${TOKEN1}" -H "Content-Type: application/json" -H "Prefer: return=representation" --data "{\"owner_session_id\":\"${OWNER}\",\"image_url\":\"${IMAGE_URL1}\",\"approx_lat\":${LAT_OWNER},\"approx_lon\":${LON_OWNER},\"status\":\"AVAILABLE\"}" "${SUPABASE_URL}/rest/v1/items")
echo "Insert HTTP $INSERT1_HTTP"; cat /tmp/multi_ins1.json | head -c 800; echo
ID1=$(cat /tmp/multi_ins1.json | python3 -c 'import sys,json; print(json.load(sys.stdin)[0]["id"])' 2>&1)
HDR=$(curl -s -D - -o /tmp/multi_tmp.txt --max-time 15 -H "apikey: ${SERVICE_KEY}" -H "Authorization: Bearer ${SERVICE_KEY}" -H "Prefer: count=exact" "${SUPABASE_URL}/rest/v1/items?select=id&limit=1" 2>&1 | grep -i "^content-range:" | head -1)
TOTAL=$(echo "$HDR" | sed -E 's/.*\/([0-9]+).*/\1/')
[ "$INSERT1_HTTP" = "201" ] && [ "$TOTAL" = "1" ] && pass "g1 items 1 AVAILABLE" || fail "g1" "HTTP $INSERT1_HTTP total $TOTAL"

echo ""
echo "=== (g2) Device2 claims Item1 ==="
CLAIM2_HTTP=$(curl -s -o /tmp/multi_claim2.json -w "%{http_code}" --max-time 15 -X POST -H "Content-Type: application/json" --data "{\"claimer_session_id\":\"${D2}\"}" "${LOCAL_BASE}/api/items/${ID1}/claim")
echo "HTTP $CLAIM2_HTTP"; cat /tmp/multi_claim2.json; echo
S2_STATUS=$(cat /tmp/multi_claim2.json | python3 -c 'import sys,json; print(json.load(sys.stdin).get("status",""))' 2>&1)
[ "$S2_STATUS" = "claimed" ] && pass "g2 claimed" || fail "g2" "got $S2_STATUS HTTP $CLAIM2_HTTP"

echo ""
echo "=== (g3) Device3 tries to claim Item1 ==="
CLAIM3_HTTP=$(curl -s -o /tmp/multi_claim3.json -w "%{http_code}" --max-time 15 -X POST -H "Content-Type: application/json" --data "{\"claimer_session_id\":\"${D3}\"}" "${LOCAL_BASE}/api/items/${ID1}/claim")
echo "HTTP $CLAIM3_HTTP"; cat /tmp/multi_claim3.json; echo
S3_STATUS=$(cat /tmp/multi_claim3.json | python3 -c 'import sys,json; print(json.load(sys.stdin).get("status",""))' 2>&1)
[ "$S3_STATUS" = "already_claimed" ] && pass "g3 already_claimed" || fail "g3" "got $S3_STATUS"
ITEM_ST=$(curl -s --max-time 15 -H "apikey: ${SERVICE_KEY}" -H "Authorization: Bearer ${SERVICE_KEY}" "${SUPABASE_URL}/rest/v1/items?id=eq.${ID1}&select=status" | python3 -c 'import sys,json; print(json.load(sys.stdin)[0]["status"])' 2>&1)
CLAIM_BY=$(curl -s --max-time 15 -H "apikey: ${SERVICE_KEY}" -H "Authorization: Bearer ${SERVICE_KEY}" "${SUPABASE_URL}/rest/v1/claims?item_id=eq.${ID1}&select=claimer_session_id&status=eq.CLAIMED" | python3 -c 'import sys,json; d=json.load(sys.stdin); print(d[0]["claimer_session_id"][:8] if d else "none")' 2>&1)
echo "Status $ITEM_ST claimed by ${CLAIM_BY}"
[ "$ITEM_ST" = "CLAIMED" ] && [ "$CLAIM_BY" = "${D2:0:8}" ] && pass "g3 still CLAIMED by D2" || fail "g3 still" "st=$ITEM_ST by=$CLAIM_BY"

echo ""
echo "=== (g4) Device3 Want (x2) ==="
W1_HTTP=$(curl -s -o /tmp/multi_want1.json -w "%{http_code}" --max-time 15 -X POST -H "Content-Type: application/json" --data "{\"wanter_session_id\":\"${D3}\"}" "${LOCAL_BASE}/api/items/${ID1}/want")
echo "Want1 HTTP $W1_HTTP"; cat /tmp/multi_want1.json; echo
W1_STATUS=$(cat /tmp/multi_want1.json | python3 -c 'import sys,json; j=json.load(sys.stdin); print(j.get("status",""), j.get("want_count",""))' 2>&1)
echo "W1 $W1_STATUS"
[ "$(echo "$W1_STATUS" | cut -d' ' -f1)" = "wanted" ] && pass "g4 want 1" || fail "g4 want1" "got $W1_STATUS"
W2_HTTP=$(curl -s -o /tmp/multi_want2.json -w "%{http_code}" --max-time 15 -X POST -H "Content-Type: application/json" --data "{\"wanter_session_id\":\"${D3}\"}" "${LOCAL_BASE}/api/items/${ID1}/want")
echo "Want2 HTTP $W2_HTTP"; cat /tmp/multi_want2.json; echo
W2_STATUS=$(cat /tmp/multi_want2.json | python3 -c 'import sys,json; j=json.load(sys.stdin); print(j.get("status",""), j.get("want_count",""))' 2>&1)
echo "W2 $W2_STATUS"
CNT_WANTA=$(curl -s --max-time 15 -H "apikey: ${SERVICE_KEY}" -H "Authorization: Bearer ${SERVICE_KEY}" -H "Prefer: count=exact" "${SUPABASE_URL}/rest/v1/wants?item_id=eq.${ID1}&select=id" -D - -o /tmp/multi_tmp.txt 2>&1 | grep -i "^content-range:" | sed -E 's/.*\/([0-9]+).*/\1/')
echo "Wants DB count $CNT_WANTA"
[ "$(echo "$W2_STATUS" | cut -d' ' -f1)" = "already_wanted" ] && [ "$CNT_WANTA" = "1" ] && pass "g4 second want already_wanted count 1" || fail "g4 second" "got $W2_STATUS count $CNT_WANTA"

echo ""
echo "=== (g5) Device2 unclaims ==="
UNCLAIM_HTTP=$(curl -s -o /tmp/multi_unclaim.json -w "%{http_code}" --max-time 15 -X POST -H "Content-Type: application/json" --data "{\"claimer_session_id\":\"${D2}\"}" "${LOCAL_BASE}/api/items/${ID1}/unclaim")
echo "Unclaim HTTP $UNCLAIM_HTTP"; cat /tmp/multi_unclaim.json; echo
UN_STATUS=$(cat /tmp/multi_unclaim.json | python3 -c 'import sys,json; print(json.load(sys.stdin).get("status",""))' 2>&1)
[ "$UN_STATUS" = "unclaimed" ] && pass "g5 unclaimed" || fail "g5" "got $UN_STATUS"
AFTER_ST=$(curl -s --max-time 15 -H "apikey: ${SERVICE_KEY}" -H "Authorization: Bearer ${SERVICE_KEY}" "${SUPABASE_URL}/rest/v1/items?id=eq.${ID1}&select=status" | python3 -c 'import sys,json; print(json.load(sys.stdin)[0]["status"])' 2>&1)
echo "After unclaim status $AFTER_ST"
# Use service key direct JSON — check CANCELLED via string contains to avoid repr/JSON mismatch
CLAIMS_AFTER_RAW=$(curl -s --max-time 15 -H "apikey: ${SERVICE_KEY}" -H "Authorization: Bearer ${SERVICE_KEY}" "${SUPABASE_URL}/rest/v1/claims?item_id=eq.${ID1}&select=status,claimer_session_id&claimer_session_id=eq.${D2}")
echo "Claims after unclaim (D2): $CLAIMS_AFTER_RAW"
if echo "$CLAIMS_AFTER_RAW" | grep -q "CANCELLED" && echo "$CLAIMS_AFTER_RAW" | grep -q "$D2"; then
  CANCELLED="yes"
else
  CANCELLED="no"
fi
[ "$AFTER_ST" = "AVAILABLE" ] && [ "$CANCELLED" = "yes" ] && pass "g5 AVAILABLE and claim CANCELLED" || fail "g5 db" "st=$AFTER_ST cancelled=$CANCELLED claims=$CLAIMS_AFTER_RAW"

echo ""
echo "=== (g6) Device3 claims Item1 again ==="
CLAIM6_HTTP=$(curl -s -o /tmp/multi_claim6.json -w "%{http_code}" --max-time 15 -X POST -H "Content-Type: application/json" --data "{\"claimer_session_id\":\"${D3}\"}" "${LOCAL_BASE}/api/items/${ID1}/claim")
echo "HTTP $CLAIM6_HTTP"; cat /tmp/multi_claim6.json; echo
S6=$(cat /tmp/multi_claim6.json | python3 -c 'import sys,json; print(json.load(sys.stdin).get("status",""))' 2>&1)
[ "$S6" = "claimed" ] && pass "g6 reclaim claimed" || fail "g6" "got $S6"

echo ""
echo "=== (h) OWNER picked up ==="
PICK_HTTP=$(curl -s -o /tmp/multi_pick.json -w "%{http_code}" --max-time 15 -X POST -H "Content-Type: application/json" --data "{\"owner_session_id\":\"${OWNER}\"}" "${LOCAL_BASE}/api/items/${ID1}/picked-up")
echo "Pickup HTTP $PICK_HTTP"; cat /tmp/multi_pick.json; echo
PICK_ST=$(cat /tmp/multi_pick.json | python3 -c 'import sys,json; print(json.load(sys.stdin).get("status",""))' 2>&1)
[ "$PICK_ST" = "picked_up" ] && pass "h picked_up" || fail "h pickup" "got $PICK_ST"
FIND_H=$(curl -s --max-time 15 -H "apikey: ${ANON_KEY}" -H "Authorization: Bearer ${ANON_KEY}" "${SUPABASE_URL}/rest/v1/items?status=in.(AVAILABLE,CLAIMED)&select=id,status")
CNT_H=$(echo "$FIND_H" | python3 -c 'import sys,json; print(len(json.load(sys.stdin)))' 2>&1)
echo "Find count $CNT_H find=$FIND_H"
[ "$CNT_H" = "0" ] && pass "h Find 0 after PICKED_UP" || fail "h Find not 0" "got $CNT_H"
if [ -n "${SERVICE_KEY:-}" ]; then
  TOT=$(curl -s -D - -o /tmp/multi_tmp.txt --max-time 15 -H "apikey: ${SERVICE_KEY}" -H "Authorization: Bearer ${SERVICE_KEY}" -H "Prefer: count=exact" "${SUPABASE_URL}/rest/v1/items?select=id&limit=1" 2>&1 | grep -i "^content-range:" | sed -E 's/.*\/([0-9]+).*/\1/')
  CLAIMS_TOT=$(curl -s -D - -o /tmp/multi_tmp.txt --max-time 15 -H "apikey: ${SERVICE_KEY}" -H "Authorization: Bearer ${SERVICE_KEY}" -H "Prefer: count=exact" "${SUPABASE_URL}/rest/v1/claims?select=id&limit=1" 2>&1 | grep -i "^content-range:" | sed -E 's/.*\/([0-9]+).*/\1/')
  WANTS_TOT=$(curl -s -D - -o /tmp/multi_tmp.txt --max-time 15 -H "apikey: ${SERVICE_KEY}" -H "Authorization: Bearer ${SERVICE_KEY}" -H "Prefer: count=exact" "${SUPABASE_URL}/rest/v1/wants?select=id&limit=1" 2>&1 | grep -i "^content-range:" | sed -E 's/.*\/([0-9]+).*/\1/')
  echo "Final items $TOT claims $CLAIMS_TOT wants $WANTS_TOT"
  [ "$TOT" = "1" ] && pass "final items 1" || fail "final items" "got $TOT"
fi

echo ""
echo "=== MULTI DONE ==="
