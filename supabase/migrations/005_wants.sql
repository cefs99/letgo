-- LetGo V0 — 005_wants.sql
-- Want signal on CLAIMED items only. No feed, no aggregation.
-- Run after 004 in the Supabase SQL Editor.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS public.wants (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    item_id uuid NOT NULL REFERENCES public.items(id) ON DELETE CASCADE,
    wanter_session_id text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (item_id, wanter_session_id)
);

CREATE INDEX IF NOT EXISTS idx_wants_item ON public.wants (item_id);
CREATE INDEX IF NOT EXISTS idx_wants_wanter ON public.wants (wanter_session_id);

CREATE OR REPLACE FUNCTION public.want_item(p_item_id uuid, p_wanter_session_id text)
RETURNS TABLE(result_status text, current_want_count bigint)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_status text;
  v_count bigint;
BEGIN
  SELECT status INTO v_status FROM public.items WHERE id = p_item_id FOR SHARE;
  IF NOT FOUND THEN
    RETURN QUERY SELECT 'not_found'::text, 0::bigint;
    RETURN;
  END IF;
  IF v_status <> 'CLAIMED' THEN
    -- Want is only valid on CLAIMED items (AVAILABLE has Claim, PICKED_UP has disappeared).
    RETURN QUERY SELECT 'invalid_status'::text, 0::bigint;
    RETURN;
  END IF;

  BEGIN
    INSERT INTO public.wants (item_id, wanter_session_id)
    VALUES (p_item_id, p_wanter_session_id);
    SELECT COUNT(*) INTO v_count FROM public.wants WHERE item_id = p_item_id;
    RETURN QUERY SELECT 'wanted'::text, v_count;
    RETURN;
  EXCEPTION
    WHEN unique_violation THEN
      SELECT COUNT(*) INTO v_count FROM public.wants WHERE item_id = p_item_id;
      RETURN QUERY SELECT 'already_wanted'::text, v_count;
      RETURN;
  END;
END;
$$;

GRANT EXECUTE ON FUNCTION public.want_item(uuid, text) TO anon, authenticated, service_role;

ALTER TABLE public.wants ENABLE ROW LEVEL SECURITY;
-- No policies → direct client INSERT/SELECT denied. Server-only via function + admin reads.
