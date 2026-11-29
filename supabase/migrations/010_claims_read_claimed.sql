-- LetGo V0 — 010_claims_read_claimed.sql
-- Find needs to know who claimed each CLAIMED item to render "Claimed by You" vs "Claimed"
-- (one extra read for the claimer map). Allow anon/authenticated to READ active claims only.
-- Writes remain deny-all (INSERT via claim_item only).
-- Run after 009.

BEGIN;

DROP POLICY IF EXISTS "claims public read active" ON public.claims;

CREATE POLICY "claims public read active"
    ON public.claims
    FOR SELECT
    USING (status = 'CLAIMED');

COMMIT;
