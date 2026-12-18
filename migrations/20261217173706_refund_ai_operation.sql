-- Server-only compensation; no provider call, scheduling or finalization.
-- The subject advisory lock matches admission/bootstrap, then wallet, then op.
CREATE FUNCTION public.refund_ai_operation(p_operation_id uuid)
RETURNS TABLE (operation_id uuid, status text, balance integer, refunded boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_subject text;
  v_op app.ai_operations;
  v_balance integer;
BEGIN
  IF p_operation_id IS NULL THEN RAISE EXCEPTION 'INVALID_ARGUMENTS'; END IF;
  SELECT o.owner_id INTO v_subject FROM app.ai_operations o WHERE o.id=p_operation_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'OPERATION_NOT_FOUND'; END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_subject,42));
  SELECT p.credit_balance INTO v_balance FROM public.profiles p WHERE p.id=v_subject FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'OPERATION_NOT_FOUND'; END IF;
  SELECT o.* INTO v_op FROM app.ai_operations o WHERE o.id=p_operation_id AND o.owner_id=v_subject FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'OPERATION_NOT_FOUND'; END IF;
  IF v_op.credits_charged <= 0 OR NOT EXISTS (
    SELECT 1 FROM public.credit_entries e WHERE e.id='OP#'||v_op.id
      AND e.owner_id=v_subject AND e.operation_id=v_op.id
      AND e.delta=-v_op.credits_charged AND e.reason=v_op.action
  ) THEN RAISE EXCEPTION 'REFUND_INTEGRITY_ERROR'; END IF;
  IF v_op.status='refunded' AND NOT EXISTS (
    SELECT 1 FROM public.credit_entries e WHERE e.id='REFUND#'||v_op.id
      AND e.owner_id=v_subject AND e.operation_id=v_op.id
      AND e.delta=v_op.credits_charged AND e.reason='refund'
  ) THEN RAISE EXCEPTION 'REFUND_INTEGRITY_ERROR'; END IF;
  IF v_op.status NOT IN ('pending','failed') THEN
    RETURN QUERY SELECT v_op.id,v_op.status,v_balance,false;
    RETURN;
  END IF;
  INSERT INTO public.credit_entries(id,owner_id,delta,reason,operation_id)
    VALUES ('REFUND#'||v_op.id,v_subject,v_op.credits_charged,'refund',v_op.id);
  UPDATE public.profiles p SET credit_balance=p.credit_balance+v_op.credits_charged
    WHERE p.id=v_subject RETURNING p.credit_balance INTO v_balance;
  UPDATE app.ai_operations o SET status='refunded',updated_at=pg_catalog.now() WHERE o.id=v_op.id;
  RETURN QUERY SELECT v_op.id,'refunded'::text,v_balance,true;
END;
$$;
REVOKE ALL ON FUNCTION public.refund_ai_operation(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.refund_ai_operation(uuid) TO service_role;
