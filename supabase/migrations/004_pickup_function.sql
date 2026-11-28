-- LetGo V0 — 004_pickup_function.sql
-- Giver-only CLAIMED -> PICKED_UP transition. Enforces the lifecycle
-- AVAILABLE -> CLAIMED -> PICKED_UP server-side.
-- Rejects anything else (e.g. claiming a PICKED_UP item is already
-- rejected in 003; picking up a non-claimed item is rejected here).
-- No READY_FOR_PICKUP in V0.
-- Run after 003 in the Supabase SQL Editor.

CREATE OR REPLACE FUNCTION public.picked_up_item(p_item_id uuid, p_owner_session_id text)
RETURNS TABLE(result_status text, picked_item_id uuid)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_item public.items%rowtype;
BEGIN
  SELECT * INTO v_item FROM public.items WHERE id = p_item_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN QUERY SELECT 'not_found'::text, p_item_id;
    RETURN;
  END IF;
  IF v_item.owner_session_id <> p_owner_session_id THEN
    RETURN QUERY SELECT 'not_owner'::text, p_item_id;
    RETURN;
  END IF;
  IF v_item.status <> 'CLAIMED' THEN
    -- Only CLAIMED -> PICKED_UP is valid. AVAILABLE or already PICKED_UP is rejected.
    RETURN QUERY SELECT 'invalid_transition'::text, p_item_id;
    RETURN;
  END IF;

  UPDATE public.items SET status = 'PICKED_UP' WHERE id = p_item_id;
  RETURN QUERY SELECT 'picked_up'::text, p_item_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.picked_up_item(uuid, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.picked_up_item(uuid, text) TO service_role;
