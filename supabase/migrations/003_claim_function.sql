-- LetGo V0 — 003_claim_function.sql
-- Atomic claim: single transaction with a row lock that flips items to
-- CLAIMED and inserts the claims row only if the item is still AVAILABLE.
-- Run after 001/002 in the Supabase SQL Editor.

CREATE OR REPLACE FUNCTION public.claim_item(p_item_id uuid, p_claim_session_id text)
RETURNS TABLE(result_status text, claimed_item_id uuid, new_claim_id uuid)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_item public.items%rowtype;
  v_claim public.claims%rowtype;
BEGIN
  SELECT * INTO v_item FROM public.items WHERE id = p_item_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN QUERY SELECT 'not_found'::text, p_item_id, NULL::uuid;
    RETURN;
  END IF;
  IF v_item.status <> 'AVAILABLE' THEN
    RETURN QUERY SELECT 'already_claimed'::text, p_item_id, NULL::uuid;
    RETURN;
  END IF;

  UPDATE public.items SET status = 'CLAIMED' WHERE id = p_item_id;

  INSERT INTO public.claims (item_id, claimer_session_id, status)
  VALUES (p_item_id, p_claim_session_id, 'CLAIMED')
  RETURNING * INTO v_claim;

  RETURN QUERY SELECT 'claimed'::text, p_item_id, v_claim.id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.claim_item(uuid, text) TO anon, authenticated;
-- Service role already has it, but be explicit for the admin client.
GRANT EXECUTE ON FUNCTION public.claim_item(uuid, text) TO service_role;
