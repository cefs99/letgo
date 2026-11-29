#!/usr/bin/env bash
set -uo pipefail
# P0: Authorization header required for /api/items/* and /api/me (verified via Supabase Auth)
# Each device has A_TOK/B_TOK/C_TOK from signup; use them below.
LOCAL_BASE="${LOCAL_BASE:-http://localhost:3000}"
PHOTO1="/Users/rahiadministrator/Downloads/Antara Kshettry.jpeg"
PHOTO2="/Users/rahiadministrator/Downloads/Ashley David.jpeg"
PHOTO3="/Users/rahiadministrator/Downloads/Ashlyn Takai.jpeg"
STORAGE_BUCKET="item-photos"
ENV_FILE=".env.local"
SUPABASE_URL=$(grep '^NEXT_PUBLIC_SUPABASE_URL=' "$ENV_FILE" | cut -d= -f2- | tr -d '[:space:]')
ANON_KEY=$(grep '^NEXT_PUBLIC_SUPABASE_ANON_KEY=' "$ENV_FILE" | cut -d= -f2- | tr -d '[:space:]')
SERVICE_KEY=$(grep '^SUPABASE_SERVICE_ROLE_KEY=' "$ENV_FILE" | cut -d= -f2- | tr -d '[:space:]' || echo "")
if [ -z "$SUPABASE_URL" ] || [ -z "$ANON_KEY" ]; then echo "FAIL: missing env"; exit 1; fi

signup() { curl -s --max-time 15 -X POST "${SUPABASE_URL}/auth/v1/signup" -H "apikey: ${ANON_KEY}" -H "Content-Type: application/json" -d '{"is_anonymous":true,"data":{}}'; }
S_A=$(signup); A_ID=$(echo "$S_A" | python3 -c 'import sys,json; print(json.load(sys.stdin)["user"]["id"])'); A_TOK=$(echo "$S_A" | python3 -c 'import sys,json; print(json.load(sys.stdin)["access_token"])')
S_B=$(signup); B_ID=$(echo "$S_B" | python3 -c 'import sys,json; print(json.load(sys.stdin)["user"]["id"])'); B_TOK=$(echo "$S_B" | python3 -c 'import sys,json; print(json.load(sys.stdin)["access_token"])')
S_C=$(signup); C_ID=$(echo "$S_C" | python3 -c 'import sys,json; print(json.load(sys.stdin)["user"]["id"])'); C_TOK=$(echo "$S_C" | python3 -c 'import sys,json; print(json.load(sys.stdin)["access_token"])')
echo "A(OWNER) ${A_ID:0:8}… B ${B_ID:0:8}… C ${C_ID:0:8}…"

pass() { echo "PASS: $1"; }
fail() { echo "FAIL: $1 — $2"; }
# Clear (use service role WITH WHERE clause)
if [ -n "${SERVICE_KEY:-}" ]; then
  python3 <<PY
import urllib.request
url="${SUPABASE_URL}"; sk="${SERVICE_KEY}"
for tbl, qs in [("claims","?item_id=not.is.null"),("items","?status=in.(AVAILABLE,CLAIMED,PICKED_UP)")]:
  req=urllib.request.Request(url+"/rest/v1/"+tbl+qs, method="DELETE")
  req.add_header("apikey", sk); req.add_header("Authorization", f"Bearer {sk}"); req.add_header("Content-Type","application/json")
  import urllib.error
  try:
    with urllib.request.urlopen(req) as r: print(r.status, tbl)
  except Exception as e:
    try:
      import urllib
      print(tbl, e, e.read()[:400] if hasattr(e,"read") else "")
    except: print(tbl, e)
PY
  for t in items claims wants; do
    hdr=$(curl -s -D - -o /tmp/3tmp.txt --max-time 15 -H "apikey: ${SERVICE_KEY}" -H "Authorization: Bearer ${SERVICE_KEY}" -H "Prefer: count=exact" "${SUPABASE_URL}/rest/v1/${t}?select=id&limit=1" 2>&1 | grep -i "^content-range:" | head -1)
    echo "$t $hdr"
  done
fi

# Band function check (node)
node_band() {
  # $1 lat $2 lon => band from A 37.683/-121.799
  node -e "
    const hav=(a,b,c,d)=>{const R=6371; const dLat=(c-a)*Math.PI/180; const dLon=(d-b)*Math.PI/180; const aa=Math.sin(dLat/2)**2+Math.cos(a*Math.PI/180)*Math.cos(c*Math.PI/180)*(Math.sin(dLon/2)**2); return 2*R*Math.asin(Math.sqrt(aa));};
    const km=hav(37.683,-121.799, $1, $2); const min=km*12;
    const band=min<=5?5:min<=10?10:min<=15?15:30;
    console.log(band + ' ' + min.toFixed(2) + ' ' + km.toFixed(3));
  "
}

# Group 1 Give
echo ""
echo "=== Group1 Give ==="
for spec in "PHOTO1 37.686 -121.799 A \$A_TOK" "PHOTO2 37.689 -121.799 B \$B_TOK" "PHOTO3 37.701 -121.799 C \$C_TOK"; do
  # Use eval for token
  set -- $spec
  photo_file="$1"; lat="$2"; lon="$3"; tok_var="$4"; id_var="$5"
  # Resolve file and token
  if [ "$photo_file" = "PHOTO1" ]; then PF="$PHOTO1"; TOK="$A_TOK"; OWNER="$A_ID"; CASE_G="G1"; else if [ "$photo_file" = "PHOTO2" ]; then PF="$PHOTO2"; TOK="$B_TOK"; OWNER="$B_ID"; CASE_G="G2"; else PF="$PHOTO3"; TOK="$C_TOK"; OWNER="$C_ID"; CASE_G="G3"; fi; fi
  UUID=$(uuidgen | tr '[:upper:]' '[:lower:]')
  PATH_ST="${OWNER}/${UUID}.jpeg"
  UP_HTTP=$(curl -s -o /tmp/3_up.json -w "%{http_code}" --max-time 30 -X POST -H "apikey: ${ANON_KEY}" -H "Authorization: Bearer ${TOK}" -H "Content-Type: image/jpeg" --data-binary "@${PF}" "${SUPABASE_URL}/storage/v1/object/${STORAGE_BUCKET}/${PATH_ST}")
  echo "${CASE_G} upload HTTP $UP_HTTP"
  if [ "$UP_HTTP" != "200" ]; then echo "FAIL: ${CASE_G} upload"; cat /tmp/3_up.json | head -c 400; else pass "${CASE_G} upload 200"; fi
  IMG="${SUPABASE_URL}/storage/v1/object/public/${STORAGE_BUCKET}/${PATH_ST}"
  INS_HTTP=$(curl -s -o /tmp/3_ins.json -w "%{http_code}" --max-time 15 -X POST -H "apikey: ${ANON_KEY}" -H "Authorization: Bearer ${TOK}" -H "Content-Type: application/json" -H "Prefer: return=representation" --data "{\"owner_session_id\":\"${OWNER}\",\"image_url\":\"${IMG}\",\"approx_lat\":${lat},\"approx_lon\":${lon},\"status\":\"AVAILABLE\"}" "${SUPABASE_URL}/rest/v1/items")
  echo "${CASE_G} insert HTTP $INS_HTTP"; cat /tmp/3_ins.json | head -c 600; echo
  # save ids
  if [ "$CASE_G" = "G1" ]; then ID1=$(cat /tmp/3_ins.json | python3 -c 'import sys,json; print(json.load(sys.stdin)[0]["id"])'); else if [ "$CASE_G" = "G2" ]; then ID2=$(cat /tmp/3_ins.json | python3 -c 'import sys,json; print(json.load(sys.stdin)[0]["id"])'); else ID3=$(cat /tmp/3_ins.json | python3 -c 'import sys,json; print(json.load(sys.stdin)[0]["id"])'); fi; fi
  STATUS=$(cat /tmp/3_ins.json | python3 -c 'import sys,json; print(json.load(sys.stdin)[0]["status"])')
  OWNER_CHECK=$(cat /tmp/3_ins.json | python3 -c 'import sys,json; print(json.load(sys.stdin)[0]["owner_session_id"])')
  if [ "$INS_HTTP" = "201" ] && [ "$STATUS" = "AVAILABLE" ] && [ "$OWNER_CHECK" = "$OWNER" ]; then pass "${CASE_G} insert AVAILABLE owner ok"; else fail "${CASE_G} insert" "http $INS_HTTP st $STATUS owner $OWNER_CHECK"; fi
done
# After G1-3: items 3
TOT_G=$(curl -s -D - -o /tmp/3_tmp.txt --max-time 15 -H "apikey: ${SERVICE_KEY}" -H "Authorization: Bearer ${SERVICE_KEY}" -H "Prefer: count=exact" "${SUPABASE_URL}/rest/v1/items?select=id&limit=1" 2>&1 | grep -i "^content-range:" | sed -E 's/.*\/([0-9]+).*/\1/')
echo "After G1-G3 items $TOT_G"
[ "$TOT_G" = "3" ] && pass "After G1-3 items 3" || fail "After G1-3" "got $TOT_G"
echo "ID1 $ID1 ID2 $ID2 ID3 $ID3"

# Group2 Find
echo ""
echo "=== Group2 Find ==="
for case in "F1 A 37.683 -121.799" "F2 B 37.687 -121.802" "F3 C 37.679 -121.795"; do
  set -- $case
  CASE_ID="$1"; LATF="$3"; LONF="$4"
  FIND=$(curl -s --max-time 15 -H "apikey: ${ANON_KEY}" -H "Authorization: Bearer ${ANON_KEY}" "${SUPABASE_URL}/rest/v1/items?status=in.(AVAILABLE,CLAIMED)&select=id,image_url,approx_lat,approx_lon,status" )
  CNT=$(echo "$FIND" | python3 -c 'import sys,json; print(len(json.load(sys.stdin)))' 2>&1)
  HAS1=$(echo "$FIND" | python3 -c "import sys,json; print(any(x['id']=='$ID1' for x in json.load(sys.stdin))) " 2>&1)
  HAS2=$(echo "$FIND" | python3 -c "import sys,json; print(any(x['id']=='$ID2' for x in json.load(sys.stdin))) " 2>&1)
  HAS3=$(echo "$FIND" | python3 -c "import sys,json; print(any(x['id']=='$ID3' for x in json.load(sys.stdin))) " 2>&1)
  echo "${CASE_ID} count $CNT has1 $HAS1 has2 $HAS2 has3 $HAS3"
  if [ "$CNT" = "3" ] && [ "$HAS1" = "True" ] && [ "$HAS2" = "True" ] && [ "$HAS3" = "True" ]; then pass "${CASE_ID} all 3 returned"; else fail "${CASE_ID}" "cnt $CNT"; fi
done
# F1 band check (python haversine, no node dependency)
echo "Band check A finder"
for coords in "37.686 -121.799 5" "37.689 -121.799 10" "37.701 -121.799 30"; do
  set -- $coords; EXPECTED="$3"
  BANDOUT=$(python3 -c "import math; a,b,c,d=37.683,-121.799,$1,$2; R=6371; dLat=(c-a)*math.pi/180; dLon=(d-b)*math.pi/180; aa=math.sin(dLat/2)**2+math.cos(a*math.pi/180)*math.cos(c*math.pi/180)*(math.sin(dLon/2)**2); km=2*R*math.asin(math.sqrt(aa)); m=km*12; b=5 if m<=5 else 10 if m<=10 else 15 if m<=15 else 30; print(b) " 2>&1)
  echo "Item $1/$2 band $BANDOUT expected $EXPECTED"
  [ "$BANDOUT" = "$EXPECTED" ] && pass "band $1 => $EXPECTED" || fail "band" "got $BANDOUT expected $EXPECTED"
done

# Group3 Claim
echo ""
echo "=== Group3 Claim/Want/Unclaim ==="
# C1
C1_HTTP=$(curl -s -o /tmp/3_c1.json -w "%{http_code}" --max-time 15 -X POST -H "Content-Type: application/json" --data "{\"claimer_session_id\":\"${A_ID}\"}" "${LOCAL_BASE}/api/items/${ID1}/claim")
echo "C1 HTTP $C1_HTTP"; cat /tmp/3_c1.json; echo
C1_ST=$(cat /tmp/3_c1.json | python3 -c 'import sys,json; print(json.load(sys.stdin).get("status",""))' 2>&1)
[ "$C1_ST" = "not_owner" ] && [ "$C1_HTTP" = "403" ] && pass "C1 owner claim rejected 403 not_owner" || fail "C1" "got $C1_ST HTTP $C1_HTTP"
# C2
C2_HTTP=$(curl -s -o /tmp/3_c2.json -w "%{http_code}" --max-time 15 -X POST -H "Content-Type: application/json" --data "{\"claimer_session_id\":\"${B_ID}\"}" "${LOCAL_BASE}/api/items/${ID1}/claim")
echo "C2 HTTP $C2_HTTP"; cat /tmp/3_c2.json; echo
C2_ST=$(cat /tmp/3_c2.json | python3 -c 'import sys,json; print(json.load(sys.stdin).get("status",""))' 2>&1)
[ "$C2_ST" = "claimed" ] && pass "C2 claimed" || fail "C2" "got $C2_ST"
# C3
C3_HTTP=$(curl -s -o /tmp/3_c3.json -w "%{http_code}" --max-time 15 -X POST -H "Content-Type: application/json" --data "{\"claimer_session_id\":\"${C_ID}\"}" "${LOCAL_BASE}/api/items/${ID1}/claim")
echo "C3 HTTP $C3_HTTP"; cat /tmp/3_c3.json; echo
C3_ST=$(cat /tmp/3_c3.json | python3 -c 'import sys,json; print(json.load(sys.stdin).get("status",""))' 2>&1)
[ "$C3_ST" = "already_claimed" ] && pass "C3 already_claimed" || fail "C3" "got $C3_ST"
# C4 want
C4_HTTP=$(curl -s -o /tmp/3_c4.json -w "%{http_code}" --max-time 15 -X POST -H "Content-Type: application/json" --data "{\"wanter_session_id\":\"${C_ID}\"}" "${LOCAL_BASE}/api/items/${ID1}/want")
echo "C4 HTTP $C4_HTTP"; cat /tmp/3_c4.json; echo
C4_ST=$(cat /tmp/3_c4.json | python3 -c 'import sys,json; print(json.load(sys.stdin).get("status",""))' 2>&1)
CNTW=$(cat /tmp/3_c4.json | python3 -c 'import sys,json; print(json.load(sys.stdin).get("want_count",""))' 2>&1)
[ "$C4_ST" = "wanted" ] && [ "$CNTW" = "1" ] && pass "C4 wanted count 1" || fail "C4" "got $C4_ST $CNTW"
# C5 want again
C5_HTTP=$(curl -s -o /tmp/3_c5.json -w "%{http_code}" --max-time 15 -X POST -H "Content-Type: application/json" --data "{\"wanter_session_id\":\"${C_ID}\"}" "${LOCAL_BASE}/api/items/${ID1}/want")
echo "C5 HTTP $C5_HTTP"; cat /tmp/3_c5.json; echo
C5_ST=$(cat /tmp/3_c5.json | python3 -c 'import sys,json; print(json.load(sys.stdin).get("status",""))' 2>&1)
CNTW2=$(cat /tmp/3_c5.json | python3 -c 'import sys,json; print(json.load(sys.stdin).get("want_count",""))' 2>&1)
[ "$C5_ST" = "already_wanted" ] && [ "$CNTW2" = "1" ] && pass "C5 already_wanted count still 1" || fail "C5" "got $C5_ST $CNTW2"
# C6 owner want
C6_HTTP=$(curl -s -o /tmp/3_c6.json -w "%{http_code}" --max-time 15 -X POST -H "Content-Type: application/json" --data "{\"wanter_session_id\":\"${A_ID}\"}" "${LOCAL_BASE}/api/items/${ID1}/want")
echo "C6 HTTP $C6_HTTP"; cat /tmp/3_c6.json; echo
C6_ST=$(cat /tmp/3_c6.json | python3 -c 'import sys,json; print(json.load(sys.stdin).get("status",""))' 2>&1)
if [ "$C6_ST" = "not_owner" ] || [ "$C6_ST" = "is_claimer" ] || [ "$C6_HTTP" = "403" ]; then pass "C6 owner want rejected $C6_ST"; else echo "FAIL GAP: C6 accepted"; echo "C6_GAP: wants count should stay 1 but got $C6_ST"; fi
WANTS_A=$(curl -s -D - -o /tmp/3_tmp.txt --max-time 15 -H "apikey: ${SERVICE_KEY}" -H "Authorization: Bearer ${SERVICE_KEY}" -H "Prefer: count=exact" "${SUPABASE_URL}/rest/v1/wants?item_id=eq.${ID1}&select=id&limit=1" 2>&1 | grep -i "^content-range:" | sed -E 's/.*\/([0-9]+).*/\1/')
echo "Wants after C6 $WANTS_A"
[ "$WANTS_A" = "1" ] && pass "C6 wants still 1" || fail "C6 count" "got $WANTS_A"

# C7 claimer want
C7_HTTP=$(curl -s -o /tmp/3_c7.json -w "%{http_code}" --max-time 15 -X POST -H "Content-Type: application/json" --data "{\"wanter_session_id\":\"${B_ID}\"}" "${LOCAL_BASE}/api/items/${ID1}/want")
echo "C7 HTTP $C7_HTTP"; cat /tmp/3_c7.json; echo
C7_ST=$(cat /tmp/3_c7.json | python3 -c 'import sys,json; print(json.load(sys.stdin).get("status",""))' 2>&1)
if [ "$C7_ST" = "not_owner" ] || [ "$C7_ST" = "is_claimer" ] || [ "$C7_HTTP" = "403" ]; then pass "C7 claimer want rejected $C7_ST"; else echo "FAIL GAP: C7 accepted"; fi
WANTS_B=$(curl -s -D - -o /tmp/3_tmp.txt --max-time 15 -H "apikey: ${SERVICE_KEY}" -H "Authorization: Bearer ${SERVICE_KEY}" -H "Prefer: count=exact" "${SUPABASE_URL}/rest/v1/wants?item_id=eq.${ID1}&select=id&limit=1" 2>&1 | grep -i "^content-range:" | sed -E 's/.*\/([0-9]+).*/\1/')
echo "Wants after C7 $WANTS_B"
[ "$WANTS_B" = "1" ] && pass "C7 wants still 1" || fail "C7 count" "got $WANTS_B"

# C8 want AVAILABLE
C8_HTTP=$(curl -s -o /tmp/3_c8.json -w "%{http_code}" --max-time 15 -X POST -H "Content-Type: application/json" --data "{\"wanter_session_id\":\"${C_ID}\"}" "${LOCAL_BASE}/api/items/${ID2}/want")
echo "C8 HTTP $C8_HTTP"; cat /tmp/3_c8.json; echo
C8_ST=$(cat /tmp/3_c8.json | python3 -c 'import sys,json; print(json.load(sys.stdin).get("status",""))' 2>&1)
[ "$C8_ST" = "invalid_status" ] && [ "$C8_HTTP" = "409" ] && pass "C8 invalid_status 409" || fail "C8" "got $C8_ST HTTP $C8_HTTP"

# C9 unclaim by non-claimer
C9_HTTP=$(curl -s -o /tmp/3_c9.json -w "%{http_code}" --max-time 15 -X POST -H "Content-Type: application/json" --data "{\"claimer_session_id\":\"${C_ID}\"}" "${LOCAL_BASE}/api/items/${ID1}/unclaim")
echo "C9 HTTP $C9_HTTP"; cat /tmp/3_c9.json; echo
C9_ST=$(cat /tmp/3_c9.json | python3 -c 'import sys,json; print(json.load(sys.stdin).get("status",""))' 2>&1)
[ "$C9_ST" = "not_claimer" ] && [ "$C9_HTTP" = "403" ] && pass "C9 not_claimer 403" || fail "C9" "got $C9_ST"

# C10 unclaim by claimer
C10_HTTP=$(curl -s -o /tmp/3_c10.json -w "%{http_code}" --max-time 15 -X POST -H "Content-Type: application/json" --data "{\"claimer_session_id\":\"${B_ID}\"}" "${LOCAL_BASE}/api/items/${ID1}/unclaim")
echo "C10 HTTP $C10_HTTP"; cat /tmp/3_c10.json; echo
C10_ST=$(cat /tmp/3_c10.json | python3 -c 'import sys,json; print(json.load(sys.stdin).get("status",""))' 2>&1)
[ "$C10_ST" = "unclaimed" ] && pass "C10 unclaimed" || fail "C10" "got $C10_ST"
AFTER_ST=$(curl -s --max-time 15 -H "apikey: ${SERVICE_KEY}" -H "Authorization: Bearer ${SERVICE_KEY}" "${SUPABASE_URL}/rest/v1/items?id=eq.${ID1}&select=status" | python3 -c 'import sys,json; print(json.load(sys.stdin)[0]["status"])' 2>&1)
echo "After unclaim $AFTER_ST"
CLAIMS_AFTER=$(curl -s --max-time 15 -H "apikey: ${SERVICE_KEY}" -H "Authorization: Bearer ${SERVICE_KEY}" "${SUPABASE_URL}/rest/v1/claims?item_id=eq.${ID1}&select=status,claimer_session_id")
echo "Claims after $CLAIMS_AFTER"
[ "$AFTER_ST" = "AVAILABLE" ] && echo "$CLAIMS_AFTER" | grep -q "CANCELLED" && pass "C10 AVAILABLE and claim CANCELLED" || fail "C10 db" "st=$AFTER_ST claims=$CLAIMS_AFTER"

# C11 unclaim again AVAILABLE
C11_HTTP=$(curl -s -o /tmp/3_c11.json -w "%{http_code}" --max-time 15 -X POST -H "Content-Type: application/json" --data "{\"claimer_session_id\":\"${B_ID}\"}" "${LOCAL_BASE}/api/items/${ID1}/unclaim")
echo "C11 HTTP $C11_HTTP"; cat /tmp/3_c11.json; echo
C11_ST=$(cat /tmp/3_c11.json | python3 -c 'import sys,json; print(json.load(sys.stdin).get("status",""))' 2>&1)
[ "$C11_ST" = "invalid_transition" ] && [ "$C11_HTTP" = "409" ] && pass "C11 invalid_transition 409" || fail "C11" "got $C11_ST"

# C12 claim again by C
C12_HTTP=$(curl -s -o /tmp/3_c12.json -w "%{http_code}" --max-time 15 -X POST -H "Content-Type: application/json" --data "{\"claimer_session_id\":\"${C_ID}\"}" "${LOCAL_BASE}/api/items/${ID1}/claim")
echo "C12 HTTP $C12_HTTP"; cat /tmp/3_c12.json; echo
C12_ST=$(cat /tmp/3_c12.json | python3 -c 'import sys,json; print(json.load(sys.stdin).get("status",""))' 2>&1)
[ "$C12_ST" = "claimed" ] && pass "C12 reclaim claimed" || fail "C12" "got $C12_ST"

# Group 6 Me Part A M1-M3 (after Group5, before Withdraw)
echo ""
echo "=== Group6 Me Part A (M1-M3) ==="
for spec_M in "M1 A ${A_ID} 1 1 0 1 0 0 0" "M2 B ${B_ID} 1 0 0 0 0 0 0" "M3 C ${C_ID} 1 0 0 0 1 0 1"; do
  set -- $spec_M; MID="$1"; SID="$3"; EXP_GIVEN="$4"; EXP_CLM="$5"; EXP_PICK="$6"; EXP_WANT="$7"; EXP_FCLM="$8"; EXP_FPICK="$9"; EXP_FWANT="${10}"
  RES=$(curl -s --max-time 15 "${LOCAL_BASE}/api/me?session_id=${SID}")
  echo "${MID} GET /me: $RES"
  MG=$(echo "$RES" | python3 -c 'import sys,json; print(json.load(sys.stdin)["my_given_total"])' 2>&1)
  MC=$(echo "$RES" | python3 -c 'import sys,json; print(json.load(sys.stdin)["my_given_claimed"])' 2>&1)
  MP=$(echo "$RES" | python3 -c 'import sys,json; print(json.load(sys.stdin)["my_given_picked_up"])' 2>&1)
  MW=$(echo "$RES" | python3 -c 'import sys,json; print(json.load(sys.stdin)["my_given_wanted"])' 2>&1)
  FC=$(echo "$RES" | python3 -c 'import sys,json; print(json.load(sys.stdin)["my_find_claimed"])' 2>&1)
  FP=$(echo "$RES" | python3 -c 'import sys,json; print(json.load(sys.stdin)["my_find_picked_up"])' 2>&1)
  FW=$(echo "$RES" | python3 -c 'import sys,json; print(json.load(sys.stdin)["my_find_wanted"])' 2>&1)
  echo "${MID} got given $MG/$MC/$MP/$MW find $FC/$FP/$FW expected $EXP_GIVEN/$EXP_CLM/$EXP_PICK/$EXP_WANT $EXP_FCLM/$EXP_FPICK/$EXP_FWANT"
  if [ "$MG" = "$EXP_GIVEN" ] && [ "$MC" = "$EXP_CLM" ] && [ "$MP" = "$EXP_PICK" ] && [ "$MW" = "$EXP_WANT" ] && [ "$FC" = "$EXP_FCLM" ] && [ "$FP" = "$EXP_FPICK" ] && [ "$FW" = "$EXP_FWANT" ]; then
    pass "${MID} Me Part A matches"
  else
    fail "${MID} Me Part A" "got $MG/$MC/$MP/$MW $FC/$FP/$FW"
  fi
done

# Group 7 Me click-through Part A (V1-V5) — read-only, before Withdraw
echo ""
echo "=== Group7 Me items Part A (V1-V5) ==="
# V1 A my_given_claimed [Item1]
V1_RES=$(curl -s --max-time 15 "${LOCAL_BASE}/api/me/items?session_id=${A_ID}&category=my_given_claimed")
echo "V1 GET my_given_claimed A: $V1_RES"
V1_IDS=$(echo "$V1_RES" | python3 -c 'import sys,json; print(sorted([x["id"] for x in json.load(sys.stdin)["items"]]))' 2>&1)
if echo "$V1_IDS" | grep -q "$ID1"; then pass "V1 A my_given_claimed [Item1]"; else fail "V1" "ids $V1_IDS"; fi
# V2 C my_find_claimed [Item1]
V2_RES=$(curl -s --max-time 15 "${LOCAL_BASE}/api/me/items?session_id=${C_ID}&category=my_find_claimed")
echo "V2 GET my_find_claimed C: $V2_RES"
V2_IDS=$(echo "$V2_RES" | python3 -c 'import sys,json; print(sorted([x["id"] for x in json.load(sys.stdin)["items"]]))' 2>&1)
if echo "$V2_IDS" | grep -q "$ID1"; then pass "V2 C my_find_claimed [Item1]"; else fail "V2" "ids $V2_IDS"; fi
# V3 A my_given_total [Item1]
V3_RES=$(curl -s --max-time 15 "${LOCAL_BASE}/api/me/items?session_id=${A_ID}&category=my_given_total")
echo "V3 GET my_given_total A: $V3_RES"
V3_IDS=$(echo "$V3_RES" | python3 -c 'import sys,json; print(sorted([x["id"] for x in json.load(sys.stdin)["items"]]))' 2>&1)
if echo "$V3_IDS" | grep -q "$ID1"; then pass "V3 A my_given_total [Item1]"; else fail "V3" "ids $V3_IDS"; fi
# V4 C my_find_wanted [Item1]
V4_RES=$(curl -s --max-time 15 "${LOCAL_BASE}/api/me/items?session_id=${C_ID}&category=my_find_wanted")
echo "V4 GET my_find_wanted C: $V4_RES"
V4_IDS=$(echo "$V4_RES" | python3 -c 'import sys,json; print(sorted([x["id"] for x in json.load(sys.stdin)["items"]]))' 2>&1)
if echo "$V4_IDS" | grep -q "$ID1"; then pass "V4 C my_find_wanted [Item1]"; else fail "V4" "ids $V4_IDS"; fi
# V5 A my_given_wanted [Item1] want_count 1
V5_RES=$(curl -s --max-time 15 "${LOCAL_BASE}/api/me/items?session_id=${A_ID}&category=my_given_wanted")
echo "V5 GET my_given_wanted A: $V5_RES"
V5_IDS=$(echo "$V5_RES" | python3 -c 'import sys,json; print(sorted([x["id"] for x in json.load(sys.stdin)["items"]]))' 2>&1)
V5_WC=$(echo "$V5_RES" | python3 -c 'import sys,json; d=json.load(sys.stdin)["items"]; print(d[0]["want_count"] if d else 0)' 2>&1)
if echo "$V5_IDS" | grep -q "$ID1" && [ "$V5_WC" = "1" ]; then pass "V5 A my_given_wanted [Item1] count 1"; else fail "V5" "ids $V5_IDS wc $V5_WC"; fi

# Group4 Withdraw
echo ""
echo "=== Group4 Withdraw ==="
# W1 B withdraws own Item2
W1_HTTP=$(curl -s -o /tmp/3_w1.json -w "%{http_code}" --max-time 15 -X POST -H "Content-Type: application/json" --data "{\"owner_session_id\":\"${B_ID}\"}" "${LOCAL_BASE}/api/items/${ID2}/withdraw")
echo "W1 HTTP $W1_HTTP"; cat /tmp/3_w1.json; echo
W1_ST=$(cat /tmp/3_w1.json | python3 -c 'import sys,json; print(json.load(sys.stdin).get("status",""))' 2>&1)
[ "$W1_ST" = "withdrawn" ] && pass "W1 withdrawn" || fail "W1" "got $W1_ST"
FIND_W1=$(curl -s --max-time 15 -H "apikey: ${ANON_KEY}" -H "Authorization: Bearer ${ANON_KEY}" "${SUPABASE_URL}/rest/v1/items?status=in.(AVAILABLE,CLAIMED)&select=id")
HAS2_W1=$(echo "$FIND_W1" | python3 -c "import sys,json; print(any(x['id']=='$ID2' for x in json.load(sys.stdin))) " 2>&1)
echo "W1 Find has2 $HAS2_W1"
[ "$HAS2_W1" = "False" ] && pass "W1 Find gone" || fail "W1 Find still" "has2=$HAS2_W1"

# W2 A withdraws own Item1 CLAIMED by C
W2_HTTP=$(curl -s -o /tmp/3_w2.json -w "%{http_code}" --max-time 15 -X POST -H "Content-Type: application/json" --data "{\"owner_session_id\":\"${A_ID}\"}" "${LOCAL_BASE}/api/items/${ID1}/withdraw")
echo "W2 HTTP $W2_HTTP"; cat /tmp/3_w2.json; echo
W2_ST=$(cat /tmp/3_w2.json | python3 -c 'import sys,json; print(json.load(sys.stdin).get("status",""))' 2>&1)
[ "$W2_ST" = "invalid_transition" ] && [ "$W2_HTTP" = "409" ] && pass "W2 invalid_transition 409" || fail "W2" "got $W2_ST"
ST_W2=$(curl -s --max-time 15 -H "apikey: ${SERVICE_KEY}" -H "Authorization: Bearer ${SERVICE_KEY}" "${SUPABASE_URL}/rest/v1/items?id=eq.${ID1}&select=status" | python3 -c 'import sys,json; print(json.load(sys.stdin)[0]["status"])' 2>&1)
echo "W2 item stays $ST_W2"
[ "$ST_W2" = "CLAIMED" ] && pass "W2 stays CLAIMED" || fail "W2 stays" "got $ST_W2"
echo "UI HINT: check device for 'This item is already claimed — you can'\''t withdraw it.' and Give list shows Mark as picked up"

# W3 B withdraws Item3 owned by C
W3_HTTP=$(curl -s -o /tmp/3_w3.json -w "%{http_code}" --max-time 15 -X POST -H "Content-Type: application/json" --data "{\"owner_session_id\":\"${B_ID}\"}" "${LOCAL_BASE}/api/items/${ID3}/withdraw")
echo "W3 HTTP $W3_HTTP"; cat /tmp/3_w3.json; echo
W3_ST=$(cat /tmp/3_w3.json | python3 -c 'import sys,json; print(json.load(sys.stdin).get("status",""))' 2>&1)
[ "$W3_ST" = "not_owner" ] && [ "$W3_HTTP" = "403" ] && pass "W3 not_owner 403" || fail "W3" "got $W3_ST"
ST_W3=$(curl -s --max-time 15 -H "apikey: ${SERVICE_KEY}" -H "Authorization: Bearer ${SERVICE_KEY}" "${SUPABASE_URL}/rest/v1/items?id=eq.${ID3}&select=status" | python3 -c 'import sys,json; print(json.load(sys.stdin)[0]["status"])' 2>&1)
echo "W3 item3 stays $ST_W3"
[ "$ST_W3" = "AVAILABLE" ] && pass "W3 stays AVAILABLE" || fail "W3 stays" "got $ST_W3"

# W4 Find each device
for DEV in A B C; do
  if [ "$DEV" = "A" ]; then TOK_FIND="$A_TOK"; else if [ "$DEV" = "B" ]; then TOK_FIND="$B_TOK"; else TOK_FIND="$C_TOK"; fi; fi
  FIND=$(curl -s --max-time 15 -H "apikey: ${ANON_KEY}" -H "Authorization: Bearer ${ANON_KEY}" "${SUPABASE_URL}/rest/v1/items?status=in.(AVAILABLE,CLAIMED)&select=id,status")
  HAS1=$(echo "$FIND" | python3 -c "import sys,json; print(any(x['id']=='$ID1' for x in json.load(sys.stdin))) " 2>&1)
  HAS2=$(echo "$FIND" | python3 -c "import sys,json; print(any(x['id']=='$ID2' for x in json.load(sys.stdin))) " 2>&1)
  HAS3=$(echo "$FIND" | python3 -c "import sys,json; print(any(x['id']=='$ID3' for x in json.load(sys.stdin))) " 2>&1)
  echo "W4 $DEV has1 $HAS1 has2 $HAS2 has3 $HAS3 find=$FIND"
  if [ "$HAS1" = "True" ] && [ "$HAS2" = "False" ] && [ "$HAS3" = "True" ]; then pass "W4 $DEV ok"; else fail "W4 $DEV" "has1=$HAS1 has2=$HAS2 has3=$HAS3"; fi
done

# W5 claim withdrawn
W5_HTTP=$(curl -s -o /tmp/3_w5.json -w "%{http_code}" --max-time 15 -X POST -H "Content-Type: application/json" --data "{\"claimer_session_id\":\"${C_ID}\"}" "${LOCAL_BASE}/api/items/${ID2}/claim")
echo "W5 HTTP $W5_HTTP"; cat /tmp/3_w5.json; echo
W5_ST=$(cat /tmp/3_w5.json | python3 -c 'import sys,json; print(json.load(sys.stdin).get("status",""))' 2>&1)
[ "$W5_ST" = "not_found" ] && pass "W5 not_found (deleted)" || fail "W5" "got $W5_ST"

# W6 picked up
W6_HTTP=$(curl -s -o /tmp/3_w6.json -w "%{http_code}" --max-time 15 -X POST -H "Content-Type: application/json" --data "{\"owner_session_id\":\"${A_ID}\"}" "${LOCAL_BASE}/api/items/${ID1}/picked-up")
echo "W6 HTTP $W6_HTTP"; cat /tmp/3_w6.json; echo
W6_ST=$(cat /tmp/3_w6.json | python3 -c 'import sys,json; print(json.load(sys.stdin).get("status",""))' 2>&1)
[ "$W6_ST" = "picked_up" ] && pass "W6 picked_up" || fail "W6" "got $W6_ST"
FIND_FINAL=$(curl -s --max-time 15 -H "apikey: ${ANON_KEY}" -H "Authorization: Bearer ${ANON_KEY}" "${SUPABASE_URL}/rest/v1/items?status=in.(AVAILABLE,CLAIMED)&select=id,status")
CNTF=$(echo "$FIND_FINAL" | python3 -c 'import sys,json; print(len(json.load(sys.stdin)))' 2>&1)
echo "Final Find count $CNTF find=$FIND_FINAL"
[ "$CNTF" = "1" ] && pass "W6 Find only Item3" || fail "W6 Find final" "got $CNTF"

# Group 6 Me Part B M4-M6 (after Group4)
echo ""
echo "=== Group6 Me Part B (M4-M6) ==="
for spec_M in "M4 A ${A_ID} 1 0 1 1 0 0 0" "M5 B ${B_ID} 0 0 0 0 0 0 0" "M6 C ${C_ID} 1 0 0 0 0 1 1"; do
  set -- $spec_M; MID="$1"; SID="$3"; EXP_GIVEN="$4"; EXP_CLM="$5"; EXP_PICK="$6"; EXP_WANT="$7"; EXP_FCLM="$8"; EXP_FPICK="$9"; EXP_FWANT="${10}"
  RES=$(curl -s --max-time 15 "${LOCAL_BASE}/api/me?session_id=${SID}")
  echo "${MID} GET /me: $RES"
  MG=$(echo "$RES" | python3 -c 'import sys,json; print(json.load(sys.stdin)["my_given_total"])' 2>&1)
  MC=$(echo "$RES" | python3 -c 'import sys,json; print(json.load(sys.stdin)["my_given_claimed"])' 2>&1)
  MP=$(echo "$RES" | python3 -c 'import sys,json; print(json.load(sys.stdin)["my_given_picked_up"])' 2>&1)
  MW=$(echo "$RES" | python3 -c 'import sys,json; print(json.load(sys.stdin)["my_given_wanted"])' 2>&1)
  FC=$(echo "$RES" | python3 -c 'import sys,json; print(json.load(sys.stdin)["my_find_claimed"])' 2>&1)
  FP=$(echo "$RES" | python3 -c 'import sys,json; print(json.load(sys.stdin)["my_find_picked_up"])' 2>&1)
  FW=$(echo "$RES" | python3 -c 'import sys,json; print(json.load(sys.stdin)["my_find_wanted"])' 2>&1)
  echo "${MID} got given $MG/$MC/$MP/$MW find $FC/$FP/$FW expected $EXP_GIVEN/$EXP_CLM/$EXP_PICK/$EXP_WANT $EXP_FCLM/$EXP_FPICK/$EXP_FWANT"
  if [ "$MG" = "$EXP_GIVEN" ] && [ "$MC" = "$EXP_CLM" ] && [ "$MP" = "$EXP_PICK" ] && [ "$MW" = "$EXP_WANT" ] && [ "$FC" = "$EXP_FCLM" ] && [ "$FP" = "$EXP_FPICK" ] && [ "$FW" = "$EXP_FWANT" ]; then
    pass "${MID} Me Part B matches"
  else
    fail "${MID} Me Part B" "got $MG/$MC/$MP/$MW $FC/$FP/$FW"
  fi
done
echo "M7: open Me tab on each device — counts should match M4-M6 (device check)"

# Group 7 Me click-through Part B (V6-V10) — read-only, after Group 4
echo ""
echo "=== Group7 Me items Part B (V6-V10) ==="
# V6 A my_given_picked_up [Item1]
V6_RES=$(curl -s --max-time 15 "${LOCAL_BASE}/api/me/items?session_id=${A_ID}&category=my_given_picked_up")
echo "V6 GET my_given_picked_up A: $V6_RES"
V6_IDS=$(echo "$V6_RES" | python3 -c 'import sys,json; print(sorted([x["id"] for x in json.load(sys.stdin)["items"]]))' 2>&1)
if echo "$V6_IDS" | grep -q "$ID1"; then pass "V6 A my_given_picked_up [Item1]"; else fail "V6" "ids $V6_IDS"; fi
# V7 C my_find_picked_up [Item1]
V7_RES=$(curl -s --max-time 15 "${LOCAL_BASE}/api/me/items?session_id=${C_ID}&category=my_find_picked_up")
echo "V7 GET my_find_picked_up C: $V7_RES"
V7_IDS=$(echo "$V7_RES" | python3 -c 'import sys,json; print(sorted([x["id"] for x in json.load(sys.stdin)["items"]]))' 2>&1)
if echo "$V7_IDS" | grep -q "$ID1"; then pass "V7 C my_find_picked_up [Item1]"; else fail "V7" "ids $V7_IDS"; fi
# V8 C my_given_total [Item3]
V8_RES=$(curl -s --max-time 15 "${LOCAL_BASE}/api/me/items?session_id=${C_ID}&category=my_given_total")
echo "V8 GET my_given_total C: $V8_RES"
V8_IDS=$(echo "$V8_RES" | python3 -c 'import sys,json; print(sorted([x["id"] for x in json.load(sys.stdin)["items"]]))' 2>&1)
if echo "$V8_IDS" | grep -q "$ID3"; then pass "V8 C my_given_total [Item3]"; else fail "V8" "ids $V8_IDS"; fi
# V9 B my_given_total []
V9_RES=$(curl -s --max-time 15 "${LOCAL_BASE}/api/me/items?session_id=${B_ID}&category=my_given_total")
echo "V9 GET my_given_total B: $V9_RES"
V9_CNT=$(echo "$V9_RES" | python3 -c 'import sys,json; print(len(json.load(sys.stdin)["items"]))' 2>&1)
if [ "$V9_CNT" = "0" ]; then pass "V9 B my_given_total []"; else fail "V9" "cnt $V9_CNT res $V9_RES"; fi
# V10 A my_find_claimed [] (Item1 PICKED_UP, not CLAIMED)
V10_RES=$(curl -s --max-time 15 "${LOCAL_BASE}/api/me/items?session_id=${A_ID}&category=my_find_claimed")
echo "V10 GET my_find_claimed A: $V10_RES"
V10_CNT=$(echo "$V10_RES" | python3 -c 'import sys,json; print(len(json.load(sys.stdin)["items"]))' 2>&1)
if [ "$V10_CNT" = "0" ]; then pass "V10 A my_find_claimed []"; else fail "V10" "cnt $V10_CNT res $V10_RES"; fi
echo "V11: tap the Me categories on device (after Part B) — same Find card view (device check)"

# Final counts
if [ -n "${SERVICE_KEY:-}" ]; then
  IT=$(curl -s -D - -o /tmp/3_tmp.txt --max-time 15 -H "apikey: ${SERVICE_KEY}" -H "Authorization: Bearer ${SERVICE_KEY}" -H "Prefer: count=exact" "${SUPABASE_URL}/rest/v1/items?select=id&limit=1" 2>&1 | grep -i "^content-range:" | sed -E 's/.*\/([0-9]+).*/\1/')
  CL=$(curl -s -D - -o /tmp/3_tmp.txt --max-time 15 -H "apikey: ${SERVICE_KEY}" -H "Authorization: Bearer ${SERVICE_KEY}" -H "Prefer: count=exact" "${SUPABASE_URL}/rest/v1/claims?select=id&limit=1" 2>&1 | grep -i "^content-range:" | sed -E 's/.*\/([0-9]+).*/\1/')
  WA=$(curl -s -D - -o /tmp/3_tmp.txt --max-time 15 -H "apikey: ${SERVICE_KEY}" -H "Authorization: Bearer ${SERVICE_KEY}" -H "Prefer: count=exact" "${SUPABASE_URL}/rest/v1/wants?select=id&limit=1" 2>&1 | grep -i "^content-range:" | sed -E 's/.*\/([0-9]+).*/\1/')
  echo "Final items $IT claims $CL wants $WA"
  # Expected: items 2 (Item1 PICKED_UP, Item3 AVAILABLE), claims 2 (B cancelled, C claimed), wants 1 (C want)
  [ "$IT" = "2" ] && pass "final items 2" || fail "final items" "got $IT"
fi

echo ""
echo "=== 3DEVICE DONE ==="
