-- LetGo V0 data model — 001_v0_schema.sql
-- Paste into Supabase Dashboard → SQL Editor → Run. Safe to re-run (idempotent).
-- Covers: items + claims tables, status constraints, Storage bucket item-photos,
-- Row Level Security (public read of AVAILABLE items, owner-only update, no direct claims insert).
-- Prereq: Supabase project with Storage enabled (default).

BEGIN;

-- Extensions
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.items (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_session_id text NOT NULL,
    image_url text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    approx_lat numeric NOT NULL,
    approx_lon numeric NOT NULL,
    pickup_note text,
    status text NOT NULL DEFAULT 'AVAILABLE',
    ai_metadata jsonb
);

-- Status constraint: AVAILABLE | CLAIMED | PICKED_UP
-- Added via DO block so re-runs don't error if the constraint already exists.
DO $$
BEGIN
    ALTER TABLE public.items
        ADD CONSTRAINT items_status_check
        CHECK (status IN ('AVAILABLE', 'CLAIMED', 'PICKED_UP'));
EXCEPTION
    WHEN duplicate_object THEN
        NULL;
END
$$;

-- Coordinate sanity (approx only — no exact-location column exists by design)
DO $$
BEGIN
    ALTER TABLE public.items
        ADD CONSTRAINT items_approx_lat_check
        CHECK (approx_lat BETWEEN -90 AND 90);
EXCEPTION WHEN duplicate_object THEN NULL;
END
$$;

DO $$
BEGIN
    ALTER TABLE public.items
        ADD CONSTRAINT items_approx_lon_check
        CHECK (approx_lon BETWEEN -180 AND 180);
EXCEPTION WHEN duplicate_object THEN NULL;
END
$$;

CREATE TABLE IF NOT EXISTS public.claims (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    item_id uuid NOT NULL REFERENCES public.items(id) ON DELETE CASCADE,
    claimer_session_id text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    status text NOT NULL DEFAULT 'CLAIMED'
);

-- Indexes for Find (AVAILABLE lookup) and ownership lookups
CREATE INDEX IF NOT EXISTS idx_items_status ON public.items (status);
CREATE INDEX IF NOT EXISTS idx_items_owner_session ON public.items (owner_session_id);
CREATE INDEX IF NOT EXISTS idx_items_created_at ON public.items (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_claims_item_id ON public.claims (item_id);
CREATE INDEX IF NOT EXISTS idx_claims_claimer ON public.claims (claimer_session_id);

-- ---------------------------------------------------------------------------
-- Storage bucket: item-photos (public read, authenticated upload only)
-- ---------------------------------------------------------------------------

INSERT INTO storage.buckets (id, name, public)
VALUES ('item-photos', 'item-photos', true)
ON CONFLICT (id) DO NOTHING;

-- Storage policies on storage.objects
-- Public read: anyone (anon + authenticated) may SELECT objects in item-photos
DROP POLICY IF EXISTS "item-photos public read" ON storage.objects;
CREATE POLICY "item-photos public read"
    ON storage.objects
    FOR SELECT
    USING (bucket_id = 'item-photos');

-- Authenticated upload only: only signed-in users may INSERT into item-photos
DROP POLICY IF EXISTS "item-photos authenticated upload" ON storage.objects;
CREATE POLICY "item-photos authenticated upload"
    ON storage.objects
    FOR INSERT
    TO authenticated
    WITH CHECK (bucket_id = 'item-photos');

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------

ALTER TABLE public.items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.claims ENABLE ROW LEVEL SECURITY;

-- items: anyone may read AVAILABLE items (approx lat/lon only by design)
-- There is NO exact-location column in this schema — approx_lat/approx_lon are
-- the only coordinates stored, so column-level exact-location leakage is
-- impossible. The policy enforces row-level visibility; column restriction
-- is enforced by schema design (no exact_* column exists).
DROP POLICY IF EXISTS "items public read AVAILABLE" ON public.items;
CREATE POLICY "items public read AVAILABLE"
    ON public.items
    FOR SELECT
    USING (status = 'AVAILABLE');

-- items: owning session may insert its own item
-- The app sets a per-request GUC: SELECT set_config('app.session_id', '<session_uuid>', false)
-- before insert/update so ownership can be checked. If using Supabase Auth instead,
-- replace the check with (auth.uid())::text.
-- This INSERT policy requires the GUC to match the supplied owner_session_id
-- when the GUC is set; if the client does not set a GUC, fall back to
-- requiring a non-empty owner_session_id so legitimate anonymous inserts still work.
DROP POLICY IF EXISTS "items owner insert" ON public.items;
CREATE POLICY "items owner insert"
    ON public.items
    FOR INSERT
    WITH CHECK (
        CASE
            WHEN NULLIF(current_setting('app.session_id', true), '') IS NOT NULL
            THEN owner_session_id = NULLIF(current_setting('app.session_id', true), '')
            ELSE owner_session_id IS NOT NULL AND owner_session_id <> ''
        END
        -- Also allow Supabase Auth users where owner_session_id equals their uid
        OR owner_session_id = (auth.uid())::text
    );

-- items: only the owning session may update its own item
DROP POLICY IF EXISTS "items owner update" ON public.items;
CREATE POLICY "items owner update"
    ON public.items
    FOR UPDATE
    USING (
        owner_session_id = NULLIF(current_setting('app.session_id', true), '')
        OR owner_session_id = (auth.uid())::text
    )
    WITH CHECK (
        owner_session_id = NULLIF(current_setting('app.session_id', true), '')
        OR owner_session_id = (auth.uid())::text
    );

-- items: delete is reserved to the owner (mirrors update permission, for completeness)
DROP POLICY IF EXISTS "items owner delete" ON public.items;
CREATE POLICY "items owner delete"
    ON public.items
    FOR DELETE
    USING (
        owner_session_id = NULLIF(current_setting('app.session_id', true), '')
        OR owner_session_id = (auth.uid())::text
    );

-- claims: NO direct client INSERT/UPDATE/DELETE/SELECT policies.
-- Direct client writes are denied by RLS (no policy = deny). Inserts must go
-- through the server-side claim function (Prompt 7) which runs as SECURITY DEFINER
-- and therefore bypasses RLS with the service role. This prevents clients from
-- creating arbitrary claims.
--
-- If you later need owners/claimers to *read* their own claims, add e.g.:
--   CREATE POLICY "claims owner read" ON public.claims FOR SELECT
--     USING (EXISTS (SELECT 1 FROM public.items i WHERE i.id = claims.item_id
--                    AND i.owner_session_id = NULLIF(current_setting('app.session_id', true), '')));
-- Do NOT add an INSERT policy for anon/authenticated here — that would defeat
-- the server-function-only guarantee.

COMMIT;
