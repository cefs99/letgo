-- LetGo V0 — 008_unclaim.sql
-- UNCLAIM: claimer can release a claim, returning item to AVAILABLE.
-- Run after 007 in the Supabase SQL Editor.

BEGIN;

CREATE OR REPLACE FUNCTION public.unclaim_item(p_item_id uuid, p_claim_session_id text)
RETURNS TABLE(result_status text, unclaimed_item_id uuid)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_item public.items%rowtype;
  v_claim public.claims%rowtype;
  v_claim_exists boolean;
BEGIN
  SELECT * INTO v_item FROM public.items WHERE id = p_item_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN QUERY SELECT 'not_found'::text, p_item_id;
    RETURN;
  END IF;
  IF v_item.status <> 'CLAIMED' THEN
    RETURN QUERY SELECT 'invalid_transition'::text, p_item_id;
    RETURN;
  END IF;

  SELECT * INTO v_claim
  FROM public.claims
  WHERE item_id = p_item_id AND status = 'CLAIMED'
  ORDER BY created_at DESC
  LIMIT 1;

  v_claim_exists := EXISTS (SELECT 1 FROM public.claims WHERE item_id = p_item_id AND claimer_session_id = p_claim_session_id AND status = 'CLAIMED');

  IF NOT v_claim_exists OR v_claim.claimer_session_id <> p_claim_session_id THEN
    RETURN QUERY SELECT 'not_claimer'::text, p_item_id;
    RETURN;
  END IF;

  UPDATE public.items SET status = 'AVAILABLE' WHERE id = p_item_id;

  -- Cancel the claim. Claims.status has no CHECK (free text) in 001, so CANCELLED is allowed.
  -- Keep the row for audit; wants are untouched.
  UPDATE public.claims
  SET status = 'CANCELLED'
  WHERE item_id = p_item_id AND claimer_session_id = p_claim_session_id AND status = 'CLAIMED';

  RETURN QUERY SELECT 'unclaimed'::text, p_item_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.unclaim_item(uuid, text) TO anon, authenticated, service_role;

COMMIT;
