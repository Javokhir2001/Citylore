-- Product pricing v1: one CityLore credit per started 500 Unicode scalar values
-- of the current question plus saved answer. Legacy operations stay unchanged.
CREATE TABLE app.chat_credit_reservations (
 operation_id uuid PRIMARY KEY REFERENCES app.ai_operations(id) ON DELETE CASCADE,
 question_characters integer NOT NULL CHECK(question_characters BETWEEN 1 AND 4000),
 max_answer_chars integer NOT NULL CHECK(max_answer_chars BETWEEN 1 AND 4000),
 reserved_credits integer NOT NULL CHECK(reserved_credits BETWEEN 1 AND 16),
 charged_credits integer CHECK(charged_credits BETWEEN 1 AND reserved_credits)
);
ALTER TABLE app.chat_credit_reservations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON app.chat_credit_reservations FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.admit_priced_chat_turn(p_subject text,p_conversation_id uuid,p_key text,p_fingerprint text,p_question text,p_max_answer_chars integer,p_max_credits integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_result jsonb; v_op app.ai_operations; v_bill app.chat_credit_reservations;
 v_reserve integer; v_extra integer;
BEGIN
 IF p_question IS NULL OR p_max_answer_chars IS NULL OR p_max_answer_chars NOT BETWEEN 1 AND 4000
   OR p_max_credits IS NULL THEN RAISE EXCEPTION 'INVALID_INPUT'; END IF;
 v_reserve:=(length(p_question)+p_max_answer_chars+499)/500;
 IF v_reserve<>p_max_credits OR v_reserve NOT BETWEEN 1 AND 16 THEN RAISE EXCEPTION 'INVALID_INPUT'; END IF;
 -- Outer gate retains ownership, burst, concurrency and provider allowances.
 v_result:=public.admit_chat_turn(p_subject,p_conversation_id,p_key,p_fingerprint,p_question);
 SELECT * INTO v_op FROM app.ai_operations WHERE id=(v_result->>'operation_id')::uuid FOR UPDATE;
 IF (v_result->>'replay')::boolean THEN
  SELECT * INTO v_bill FROM app.chat_credit_reservations WHERE operation_id=v_op.id;
  IF NOT FOUND OR v_bill.max_answer_chars<>p_max_answer_chars OR v_bill.reserved_credits<>p_max_credits
    OR v_bill.question_characters<>length(p_question) THEN RAISE EXCEPTION 'IDEMPOTENCY_KEY_REUSED'; END IF;
 ELSE
  v_extra:=v_reserve-v_op.credits_charged;
  UPDATE public.profiles SET credit_balance=credit_balance-v_extra WHERE id=p_subject AND credit_balance>=v_extra;
  IF NOT FOUND THEN RAISE EXCEPTION 'INSUFFICIENT_CREDITS'; END IF;
  UPDATE public.credit_entries SET delta=-v_reserve WHERE id='OP#'||v_op.id AND owner_id=p_subject
    AND operation_id=v_op.id AND delta=-v_op.credits_charged AND reason='chat_message';
  IF NOT FOUND THEN RAISE EXCEPTION 'BILLING_INTEGRITY_ERROR'; END IF;
  UPDATE app.ai_operations SET credits_charged=v_reserve WHERE id=v_op.id;
  INSERT INTO app.chat_credit_reservations(operation_id,question_characters,max_answer_chars,reserved_credits)
    VALUES(v_op.id,length(p_question),p_max_answer_chars,v_reserve);
  SELECT * INTO v_bill FROM app.chat_credit_reservations WHERE operation_id=v_op.id;
 END IF;
 RETURN v_result||jsonb_build_object('billing',jsonb_build_object('max_answer_chars',v_bill.max_answer_chars,
   'reserved_credits',v_bill.reserved_credits,'question_characters',v_bill.question_characters));
END; $$;
REVOKE ALL ON FUNCTION public.admit_priced_chat_turn(text,uuid,text,text,text,integer,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.admit_priced_chat_turn(text,uuid,text,text,text,integer,integer) TO service_role;

CREATE FUNCTION public.finalize_priced_chat_turn(p_operation_id uuid,p_result_msg jsonb)
RETURNS TABLE(operation_id uuid,status text,result_message_id uuid,replay boolean,charged_credits integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_subject text; v_op app.ai_operations; v_bill app.chat_credit_reservations;
 v_final record; v_actual integer; v_unused integer;
BEGIN
 SELECT o.owner_id INTO v_subject FROM app.ai_operations o WHERE o.id=p_operation_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'OPERATION_NOT_FOUND'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_subject,42));
 PERFORM 1 FROM public.profiles WHERE id=v_subject FOR UPDATE;
 SELECT * INTO v_op FROM app.ai_operations o WHERE o.id=p_operation_id AND o.owner_id=v_subject FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'OPERATION_NOT_FOUND'; END IF;
 SELECT * INTO v_bill FROM app.chat_credit_reservations b WHERE b.operation_id=v_op.id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'BILLING_INTEGRITY_ERROR'; END IF;
 IF v_op.status='pending' THEN
  IF jsonb_typeof(p_result_msg->'content') IS DISTINCT FROM 'string'
    OR length(p_result_msg->>'content')>v_bill.max_answer_chars THEN RAISE EXCEPTION 'INVALID_INPUT'; END IF;
  IF v_op.credits_charged<>v_bill.reserved_credits OR NOT EXISTS(SELECT 1 FROM public.credit_entries e
    WHERE e.id='OP#'||v_op.id AND e.owner_id=v_subject AND e.operation_id=v_op.id
      AND e.delta=-v_bill.reserved_credits AND e.reason='chat_message') THEN RAISE EXCEPTION 'BILLING_INTEGRITY_ERROR'; END IF;
  v_actual:=(v_bill.question_characters+length(p_result_msg->>'content')+499)/500;
 END IF;
 SELECT * INTO v_final FROM public.finalize_ai_operation(p_operation_id,'succeeded',p_result_msg);
 IF v_final.status='succeeded' AND NOT v_final.replay THEN
  v_unused:=v_bill.reserved_credits-v_actual;
  IF v_unused<0 THEN RAISE EXCEPTION 'BILLING_INTEGRITY_ERROR'; END IF;
  IF v_unused>0 THEN
   INSERT INTO public.credit_entries(id,owner_id,delta,reason,operation_id)
     VALUES('SETTLEMENT#'||v_op.id,v_subject,v_unused,'refund',v_op.id);
   UPDATE public.profiles SET credit_balance=credit_balance+v_unused WHERE id=v_subject;
  END IF;
  UPDATE app.chat_credit_reservations b SET charged_credits=v_actual WHERE b.operation_id=v_op.id;
  v_bill.charged_credits:=v_actual;
 END IF;
 RETURN QUERY SELECT v_final.operation_id,v_final.status,v_final.result_message_id,v_final.replay,v_bill.charged_credits;
END; $$;
REVOKE ALL ON FUNCTION public.finalize_priced_chat_turn(uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_priced_chat_turn(uuid,jsonb) TO service_role;
