#!/usr/bin/env bash
set -uo pipefail
LOCAL_BASE="${LOCAL_BASE:-http://localhost:3000}"
STORAGE_BUCKET="item-photos"
ENV_FILE=".env.local"
SUPABASE_URL=$(grep '^NEXT_PUBLIC_SUPABASE_URL=' "$ENV_FILE" | cut -d= -f2- | tr -d '[:space:]')
ANON_KEY=$(grep '^NEXT_PUBLIC_SUPABASE_ANON_KEY=' "$ENV_FILE" | cut -d= -f2- | tr -d '[:space:]')
SERVICE_KEY=$(grep '^SUPABASE_SERVICE_ROLE_KEY=' "$ENV_FILE" | cut -d= -f2- | tr -d '[:space:]' || echo "")

signup() { curl -s --max-time 15 -X POST "${SUPABASE_URL}/auth/v1/signup" -H "apikey: ${ANON_KEY}" -H "Content-Type: application/json" -d '{"is_anonymous":true,"data":{}}'; }
S_A=$(signup); A_ID=$(echo "$S_A" | python3 -c 'import sys,json; print(json.load(sys.stdin)["user"]["id"])'); A_TOK=$(echo "$S_A" | python3 -c 'import sys,json; print(json.load(sys.stdin)["access_token"])')
S_B=$(signup); B_ID=$(echo "$S_B" | python3 -c 'import sys,json; print(json.load(sys.stdin)["user"]["id"])'); B_TOK=$(echo "$S_B" | python3 -c 'import sys,json; print(json.load(sys.stdin)["access_token"])')

# Create one AVAILABLE item owned by A
UUID=$(uuidgen | tr '[:upper:]' '[:lower:]')
PATH_ST="${A_ID}/${UUID}.jpeg"
echo "=== Setup: A gives (via anon + AUTH_TOKEN) ==="
UP_HTTP=$(curl -s -o /tmp/authz_up.json -w "%{http_code}" --max-time 30 -X POST -H "apikey: ${ANON_KEY}" -H "Authorization: Bearer ${A_TOK}" -H "Content-Type: image/jpeg" --data-binary "@docs/demo-script.md" "${SUPABASE_URL}/storage/v1/object/${STORAGE_BUCKET}/${PATH_ST}" 2>&1 | head)
# Actually need a real image; use docs file as image? Use demo, but upload may succeed with any binary as image/jpeg? Use a tiny PNG instead
# Use the icon if available
if [ -f "public/apple-touch-icon.png" ]; then UP_FILE="public/apple-touch-icon.png"; else UP_FILE="docs/demo-script.md"; fi
UP_HTTP=$(curl -s -o /tmp/authz_up.json -w "%{http_code}" --max-time 30 -X POST -H "apikey: ${ANON_KEY}" -H "Authorization: Bearer ${A_TOK}" -H "Content-Type: image/png" --data-binary "@${UP_FILE}" "${SUPABASE_URL}/storage/v1/object/${STORAGE_BUCKET}/${PATH_ST}")
echo "Upload HTTP $UP_HTTP"; cat /tmp/authz_up.json | head -c 300; echo
IMG="${SUPABASE_URL}/storage/v1/object/public/${STORAGE_BUCKET}/${PATH_ST}"
INS_HTTP=$(curl -s -o /tmp/authz_ins.json -w "%{http_code}" --max-time 15 -X POST -H "apikey: ${ANON_KEY}" -H "Authorization: Bearer ${A_TOK}" -H "Content-Type: application/json" -H "Prefer: return=representation" --data "{\"owner_session_id\":\"${A_ID}\",\"image_url\":\"${IMG}\",\"approx_lat\":37.683,\"approx_lon\":-121.799,\"status\":\"AVAILABLE\"}" "${SUPABASE_URL}/rest/v1/items" 2>&1 | head)
echo "Insert HTTP $INS_HTTP"; cat /tmp/authz_ins.json | head -c 500; echo
ID=$(cat /tmp/authz_ins.json | python3 -c 'import sys,json; print(json.load(sys.stdin)[0]["id"])' 2>&1)
echo "ID $ID"

pass() { echo "PASS: $1"; }
fail() { echo "FAIL: $1 — $2"; exit 1; }

echo "=== N1 No token -> 401 ==="
HTTP1=$(curl -s -o /tmp/authz_n1.json -w "%{http_code}" --max-time 15 -X POST -H "Content-Type: application/json" --data "{\"claimer_session_id\":\"${B_ID}\"}" "${LOCAL_BASE}/api/items/${ID}/claim" 2>&1)
echo "N1 HTTP $HTTP1"; cat /tmp/authz_n1.json | head -c 300; echo
[ "$HTTP1" = "401" ] && pass "N1 401" || fail "N1" "got $HTTP1"

echo "=== N2 Impersonation (B token, body A id) -> 403 ==="
HTTP2=$(curl -s -o /tmp/authz_n2.json -w "%{http_code}" --max-time 15 -X POST -H "Content-Type: application/json" -H "Authorization: Bearer ${B_TOK}" --data "{\"claimer_session_id\":\"${A_ID}\"}" "${LOCAL_BASE}/api/items/${ID}/claim" 2>&1)
echo "N2 HTTP $HTTP2"; cat /tmp/authz_n2.json | head -c 300; echo
[ "$HTTP2" = "403" ] && pass "N2 impersonation 403" || fail "N2" "got $HTTP2"

echo "=== N3 Owner claim own (A token) -> 403 not_owner ==="
HTTP3=$(curl -s -o /tmp/authz_n3.json -w "%{http_code}" --max-time 15 -X POST -H "Content-Type: application/json" -H "Authorization: Bearer ${A_TOK}" --data "{\"claimer_session_id\":\"${A_ID}\"}" "${LOCAL_BASE}/api/items/${ID}/claim" 2>&1)
echo "N3 HTTP $HTTP3"; cat /tmp/authz_n3.json | head -c 300; echo
[ "$HTTP3" = "403" ] && pass "N3 owner claim 403" || fail "N3" "got $HTTP3"

echo "=== N4 B claim legit ==="
HTTP4=$(curl -s -o /tmp/authz_n4.json -w "%{http_code}" --max-time 15 -X POST -H "Content-Type: application/json" -H "Authorization: Bearer ${B_TOK}" --data "{\"claimer_session_id\":\"${B_ID}\"}" "${LOCAL_BASE}/api/items/${ID}/claim" 2>&1)
echo "N4 HTTP $HTTP4"; cat /tmp/authz_n4.json | head -c 300; echo
N4_ST=$(cat /tmp/authz_n4.json | python3 -c 'import sys,json; print(json.load(sys.stdin).get("status",""))' 2>&1)
[ "$HTTP4" = "200" ] && [ "$N4_ST" = "claimed" ] && pass "N4 B claim 200 claimed" || fail "N4" "got $N4_ST HTTP $HTTP4"

echo "=== N5 Want by owner (A) -> 403 ==="
HTTP5=$(curl -s -o /tmp/authz_n5.json -w "%{http_code}" --max-time 15 -X POST -H "Content-Type: application/json" -H "Authorization: Bearer ${A_TOK}" --data "{\"wanter_session_id\":\"${A_ID}\"}" "${LOCAL_BASE}/api/items/${ID}/want" 2>&1)
echo "N5 HTTP $HTTP5"; cat /tmp/authz_n5.json | head -c 300; echo
[ "$HTTP5" = "403" ] && pass "N5 owner want 403" || fail "N5" "got $HTTP5"

echo "=== N6 Want by claimer (B) -> 403 ==="
HTTP6=$(curl -s -o /tmp/authz_n6.json -w "%{http_code}" --max-time 15 -X POST -H "Content-Type: application/json" -H "Authorization: Bearer ${B_TOK}" --data "{\"wanter_session_id\":\"${B_ID}\"}" "${LOCAL_BASE}/api/items/${ID}/want" 2>&1)
echo "N6 HTTP $HTTP6"; cat /tmp/authz_n6.json | head -c 300; echo
[ "$HTTP6" = "403" ] && pass "N6 claimer want 403" || fail "N6" "got $HTTP6"

echo "=== N7 Withdraw by non-owner (B) -> 403 ==="
HTTP7=$(curl -s -o /tmp/authz_n7.json -w "%{http_code}" --max-time 15 -X POST -H "Content-Type: application/json" -H "Authorization: Bearer ${B_TOK}" --data "{\"owner_session_id\":\"${B_ID}\"}" "${LOCAL_BASE}/api/items/${ID}/withdraw" 2>&1)
echo "N7 HTTP $HTTP7"; cat /tmp/authz_n7.json | head -c 300; echo
[ "$HTTP7" = "403" ] && pass "N7 withdraw non-owner 403" || fail "N7" "got $HTTP7"

echo "=== N8 Picked-up by non-owner (B) -> 403 ==="
HTTP8=$(curl -s -o /tmp/authz_n8.json -w "%{http_code}" --max-time 15 -X POST -H "Content-Type: application/json" -H "Authorization: Bearer ${B_TOK}" --data "{\"owner_session_id\":\"${B_ID}\"}" "${LOCAL_BASE}/api/items/${ID}/picked-up" 2>&1)
echo "N8 HTTP $HTTP8"; cat /tmp/authz_n8.json | head -c 300; echo
[ "$HTTP8" = "403" ] && pass "N8 picked-up non-owner 403" || fail "N8" "got $HTTP8"

echo "=== N9 Me with impersonated session_id query (A token, B query) -> returns A counts ==="
ME_RES=$(curl -s --max-time 15 -H "Authorization: Bearer ${A_TOK}" "${LOCAL_BASE}/api/me?session_id=${B_ID}" 2>&1)
echo "Me HTTP $ME_RES"
ME_GIVEN=$(echo "$ME_RES" | python3 -c 'import sys,json; print(json.load(sys.stdin)["my_given_total"])' 2>&1 || echo "err")
echo "Me given_total $ME_GIVEN"
[ "$ME_GIVEN" = "1" ] && pass "N9 Me ignores query, uses token (A given 1)" || fail "N9 Me impersonation" "got $ME_GIVEN"

echo "=== N10 Me items without token -> 401 ==="
ME_NO=$(curl -s -o /tmp/authz_n10.json -w "%{http_code}" --max-time 15 "${LOCAL_BASE}/api/me/items?category=my_given_total" 2>&1)
echo "N10 HTTP $ME_NO"; cat /tmp/authz_n10.json | head -c 300; echo
[ "$ME_NO" = "401" ] && pass "N10 me items 401" || fail "N10" "got $ME_NO"

echo "=== N11 Direct RPC denial (anon cannot call claim_item/want_item) ==="
# Direct RLS/RPC denial via anon key (no service role): try to call claim_item via RPC as anon
RPC_RESP=$(curl -s -o /tmp/authz_rpc.json -w "%{http_code}" --max-time 15 -X POST -H "apikey: ${ANON_KEY}" -H "Authorization: Bearer ${ANON_KEY}" -H "Content-Type: application/json" --data "{\"p_item_id\":\"${ID}\",\"p_claim_session_id\":\"${B_ID}\"}" "${SUPABASE_URL}/rest/v1/rpc/claim_item" 2>&1)
echo "N11 RPC HTTP $RPC_RESP"; cat /tmp/authz_rpc.json | head -c 600; echo
if echo "$RPC_RESP" | grep -q "403\|404\|401" || echo "$RPC_RESP" | grep -q "42501\|function.*does not exist\|permission"; then pass "N11 RPC not publicly executable (denied)"; else fail "N11 RPC should be denied" "got $RPC_RESP $(cat /tmp/authz_rpc.json)"; fi

echo "=== AUTHZ DONE ==="
