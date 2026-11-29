-- LetGo P0 — 012_authz_hardening.sql
-- Essential SQL safeguards for production. Run after 011.

BEGIN;

-- (a) Tighten INSERT: owner must equal auth.uid() and initial AVAILABLE
DROP POLICY IF EXISTS "items owner insert" ON public.items;
CREATE POLICY "items owner insert"
    ON public.items
    FOR INSERT TO authenticated
    WITH CHECK (
      owner_session_id = (auth.uid())::text
      AND status = 'AVAILABLE'
    );

-- (b) Remove direct UPDATE/DELETE for owner (writes go through RPCs with verified identity)
DROP POLICY IF EXISTS "items owner update" ON public.items;
DROP POLICY IF EXISTS "items owner delete" ON public.items;
-- No replacement: anon/authenticated now have only SELECT (AVAILABLE+CLAIMED) via 006
-- and the tightened INSERT above. UPDATE/DELETE via anon/authenticated are denied.

-- (c) Restrict sensitive columns on public SELECT (Find feed/detail must not expose them).
-- pickup_note and raw owner_session_id are not needed publicly; use is_my_item/is_my_claim via API.
REVOKE SELECT (pickup_note) ON public.items FROM PUBLIC, anon, authenticated;
REVOKE SELECT (owner_session_id) ON public.items FROM PUBLIC, anon, authenticated;
-- Owner/claimer now get is_my_item/is_my_claim via GET /api/items/[id]/want and /claim-status, not raw ids.
-- Keep SELECT on safe columns for anon/authenticated (already granted via RLS).

-- Storage INSERT: restrict to owner-prefixed paths
DROP POLICY IF EXISTS "item-photos authenticated upload" ON storage.objects;
DROP POLICY IF EXISTS "item-photos owner-prefixed upload" ON storage.objects;
CREATE POLICY "item-photos owner-prefixed upload"
    ON storage.objects
    FOR INSERT TO authenticated
    WITH CHECK (
      bucket_id = 'item-photos'
      AND (storage.foldername(name))[1] = (auth.uid())::text
    );

COMMIT;
