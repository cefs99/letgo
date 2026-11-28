-- LetGo V0 — 006_items_read_claimed.sql
-- Find now shows AVAILABLE + CLAIMED (for Want signal); PICKED_UP stays hidden.
-- Run after 005 in the Supabase SQL Editor. Only the SELECT policy is changed.

BEGIN;

DROP POLICY IF EXISTS "items public read AVAILABLE" ON public.items;
DROP POLICY IF EXISTS "items public read AVAILABLE+CLAIMED" ON public.items;

CREATE POLICY "items public read AVAILABLE+CLAIMED"
    ON public.items
    FOR SELECT
    USING (status IN ('AVAILABLE', 'CLAIMED'));

COMMIT;
