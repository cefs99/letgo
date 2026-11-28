-- LetGo V0 — 002_allow_null_coords.sql
-- Allow items.approx_lat / approx_lon to be NULL so Give still publishes when
-- browser geolocation is denied/unavailable (acceptance: location fields empty).
-- Run after 001_v0_schema.sql. Idempotent.

ALTER TABLE public.items ALTER COLUMN approx_lat DROP NOT NULL;
ALTER TABLE public.items ALTER COLUMN approx_lon DROP NOT NULL;

-- Ensure range checks still exist and allow NULL (Postgres CHECK with NULL passes,
-- but re-add defensively so fresh installs that only run 001 + 002 stay consistent).
DO $$
BEGIN
    ALTER TABLE public.items ADD CONSTRAINT items_approx_lat_check CHECK (approx_lat IS NULL OR approx_lat BETWEEN -90 AND 90);
EXCEPTION WHEN duplicate_object THEN NULL;
END
$$;

DO $$
BEGIN
    ALTER TABLE public.items ADD CONSTRAINT items_approx_lon_check CHECK (approx_lon IS NULL OR approx_lon BETWEEN -180 AND 180);
EXCEPTION WHEN duplicate_object THEN NULL;
END
$$;
