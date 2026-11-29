-- LetGo V0 — 009_want_checks.sql
-- Want only from a third party on a CLAIMED item: owner and claimer are rejected.
-- Run after 008.

BEGIN;

CREATE OR REPLACE FUNCTION public.want_item(p_item_id uuid, p_wanter_session_id text)
RETURNS TABLE(result_status text, current_want_count bigint)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_item public.items%rowtype;
  v_claim public.claims%rowtype;
  v_count bigint;
BEGIN
  SELECT * INTO v_item FROM public.items WHERE id = p_item_id FOR SHARE;
  IF NOT FOUND THEN
    RETURN QUERY SELECT 'not_found'::text, 0::bigint;
    RETURN;
  END IF;
  IF v_item.status <> 'CLAIMED' THEN
    RETURN QUERY SELECT 'invalid_status'::text, 0::bigint;
    RETURN;
  END IF;
  IF v_item.owner_session_id = p_wanter_session_id THEN
    SELECT COUNT(*) INTO v_count FROM public.wants WHERE item_id = p_item_id;
    RETURN QUERY SELECT 'not_owner'::text, v_count;
    RETURN;
  END IF;

  SELECT * INTO v_claim
  FROM public.claims
  WHERE item_id = p_item_id AND status = 'CLAIMED'
  ORDER BY created_at DESC
  LIMIT 1;

  IF FOUND AND v_claim.claimer_session_id = p_wanter_session_id THEN
    SELECT COUNT(*) INTO v_count FROM public.wants WHERE item_id = p_item_id;
    RETURN QUERY SELECT 'is_claimer'::text, v_count;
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

COMMIT;
