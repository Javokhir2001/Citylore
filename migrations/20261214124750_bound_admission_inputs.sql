-- Bound opaque admission identifiers without changing prior migration checksums.
-- Server-only admission (docs/03-data-model.md §2.1). The calling route must
-- validate the session/ownership and compute the fingerprint from resolved inputs.
-- This function never invokes a provider or implements terminal-state settlement.
CREATE OR REPLACE FUNCTION public.begin_ai_operation(
  p_subject text, p_action text, p_idem_key text, p_fingerprint text
) RETURNS TABLE (operation_id uuid, status text, balance integer, replay boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_price integer;
  v_op app.ai_operations;
  v_balance integer;
BEGIN
  IF p_subject IS NULL OR p_action IS NULL OR p_idem_key IS NULL OR p_fingerprint IS NULL
    OR pg_catalog.btrim(p_subject) = '' OR pg_catalog.btrim(p_action) = ''
    OR pg_catalog.btrim(p_idem_key) = '' OR pg_catalog.btrim(p_fingerprint) = ''
    OR pg_catalog.length(p_idem_key) > 200 OR pg_catalog.length(p_fingerprint) > 200 THEN
    RAISE EXCEPTION 'INVALID_ARGUMENTS';
  END IF;
  -- Same transaction-scoped subject lock as bootstrap and future deletion.
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_subject,42));
  IF EXISTS (SELECT 1 FROM app.deleted_subjects d WHERE d.subject=p_subject) THEN
    RAISE EXCEPTION 'ACCOUNT_DELETING';
  END IF;
  SELECT p.credits INTO v_price FROM app.action_prices p WHERE p.action=p_action;
  IF NOT FOUND THEN RAISE EXCEPTION 'UNKNOWN_ACTION'; END IF;
  SELECT p.credit_balance INTO v_balance FROM public.profiles p WHERE p.id=p_subject FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NO_PROFILE'; END IF;

  SELECT o.* INTO v_op FROM app.ai_operations o
    WHERE o.owner_id=p_subject AND o.idempotency_key=p_idem_key;
  IF FOUND THEN
    IF v_op.action <> p_action OR v_op.payload_fingerprint <> p_fingerprint THEN
      RAISE EXCEPTION 'IDEMPOTENCY_KEY_REUSED';
    END IF;
    RETURN QUERY SELECT v_op.id,v_op.status,v_balance,true;
    RETURN;
  END IF;
  IF v_balance < v_price THEN RAISE EXCEPTION 'INSUFFICIENT_CREDITS'; END IF;
  INSERT INTO app.ai_operations (owner_id,action,idempotency_key,payload_fingerprint,credits_charged)
    VALUES (p_subject,p_action,p_idem_key,p_fingerprint,v_price) RETURNING * INTO v_op;
  INSERT INTO public.credit_entries (id,owner_id,delta,reason,operation_id)
    VALUES ('OP#'||v_op.id,p_subject,-v_price,p_action,v_op.id);
  UPDATE public.profiles p SET credit_balance=p.credit_balance-v_price
    WHERE p.id=p_subject RETURNING p.credit_balance INTO v_balance;
  RETURN QUERY SELECT v_op.id,'pending'::text,v_balance,false;
END;
$$;
REVOKE ALL ON FUNCTION public.begin_ai_operation(text,text,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.begin_ai_operation(text,text,text,text) TO service_role;