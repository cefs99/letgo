-- LetGo P0 — 011_revoke_public_authz.sql
-- Authorization hardening: remove public execution grants, drop public claims read, keep
-- service_role as the only EXECUTE path (routes call via admin client with verified id).

BEGIN;

-- Remove unnecessary public EXECUTE on all DEFINER functions (keep service_role)
REVOKE ALL ON FUNCTION public.claim_item(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_item(uuid, text) TO service_role;

REVOKE ALL ON FUNCTION public.picked_up_item(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.picked_up_item(uuid, text) TO service_role;

REVOKE ALL ON FUNCTION public.want_item(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.want_item(uuid, text) TO service_role;

REVOKE ALL ON FUNCTION public.unclaim_item(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.unclaim_item(uuid, text) TO service_role;

-- Remove public exposure of claimer_session_id (added in 010 for Find claimer map).
-- Find now uses GET /api/items/claim-status (is_my_claim only), so direct reads are denied again.
DROP POLICY IF EXISTS "claims public read active" ON public.claims;

COMMIT;
