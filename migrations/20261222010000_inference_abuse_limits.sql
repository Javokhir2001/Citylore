-- Additive launch safety limits; applied migration bytes remain unchanged.
-- Preserve a disabled installation and never increase an operator's lower cap.
ALTER TABLE app.ai_runtime_config ALTER COLUMN daily_cap SET DEFAULT 100;
UPDATE app.ai_runtime_config SET daily_cap=LEAST(daily_cap,100);
ALTER TABLE app.ai_runtime_config DROP CONSTRAINT ai_runtime_config_daily_cap_check;
ALTER TABLE app.ai_runtime_config ADD CHECK(daily_cap BETWEEN 1 AND 100);
UPDATE app.ai_runtime_config SET attempts_per_minute=LEAST(attempts_per_minute,6);
ALTER TABLE app.ai_runtime_config DROP CONSTRAINT ai_runtime_config_attempts_per_minute_check;
ALTER TABLE app.ai_runtime_config ADD CHECK(attempts_per_minute BETWEEN 1 AND 6);

-- No owner/content and deliberately no cascading FK: deleting a conversation,
-- operation or account must not erase global attempt history.
CREATE TABLE app.inference_attempts (
  operation_id uuid PRIMARY KEY,
  admitted_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL
);
CREATE INDEX inference_attempts_admitted_at_idx ON app.inference_attempts(admitted_at);
ALTER TABLE app.inference_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON app.inference_attempts FROM PUBLIC,anon,authenticated,service_role;
INSERT INTO app.inference_attempts
  SELECT o.id,o.created_at,t.expires_at FROM app.ai_operations o
  JOIN app.chat_turns t ON t.operation_id=o.id;

-- Preserve the canonical ownership, debit, context and recovery implementation
-- behind a private entry point. Clients cannot bypass the outer admission gate.
ALTER FUNCTION public.admit_chat_turn(text,uuid,text,text,text) SET SCHEMA app;
REVOKE ALL ON FUNCTION app.admit_chat_turn(text,uuid,text,text,text) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.admit_chat_turn(p_subject text,p_conversation_id uuid,p_key text,p_fingerprint text,p_question text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_result jsonb;
BEGIN
  -- Same lock order as canonical lifecycle writers: subject, then global gate.
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_subject,42));
  PERFORM 1 FROM app.ai_runtime_config WHERE singleton=true FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'AI_DISABLED'; END IF;
  -- Replays still undergo canonical fingerprint/ownership validation.
  IF EXISTS(SELECT 1 FROM app.ai_operations WHERE owner_id=p_subject AND idempotency_key=p_key) THEN
    RETURN app.admit_chat_turn(p_subject,p_conversation_id,p_key,p_fingerprint,p_question);
  END IF;
  IF EXISTS(SELECT 1 FROM app.ai_operations o JOIN app.chat_turns t ON t.operation_id=o.id
    WHERE o.owner_id=p_subject AND o.conversation_id=p_conversation_id AND o.status='pending'
      AND t.expires_at>clock_timestamp()) THEN RAISE EXCEPTION 'TURN_PENDING'; END IF;
  IF EXISTS(SELECT 1 FROM app.ai_operations o JOIN app.chat_turns t ON t.operation_id=o.id
    WHERE o.owner_id=p_subject AND o.status='pending' AND t.expires_at>clock_timestamp()) THEN
    RAISE EXCEPTION 'RATE_LIMITED';
  END IF;
  IF (SELECT count(*) FROM app.inference_attempts a LEFT JOIN app.ai_operations o ON o.id=a.operation_id
    WHERE a.expires_at>clock_timestamp() AND (o.id IS NULL OR o.status='pending'))>=5 THEN
    RAISE EXCEPTION 'RATE_LIMITED';
  END IF;
  -- Retain every UTC budget row: refunds/deletions never decrement these.
  IF (SELECT coalesce(sum(reserved_units),0) FROM app.provider_budget)>=1000 THEN
    RAISE EXCEPTION 'PROVIDER_BUDGET_EXHAUSTED';
  END IF;
  IF (SELECT count(*) FROM app.inference_attempts WHERE admitted_at>clock_timestamp()-interval '1 minute')>=10 THEN
    RAISE EXCEPTION 'RATE_LIMITED';
  END IF;
  v_result:=app.admit_chat_turn(p_subject,p_conversation_id,p_key,p_fingerprint,p_question);
  INSERT INTO app.inference_attempts(operation_id,admitted_at,expires_at)
    SELECT o.id,clock_timestamp(),t.expires_at FROM app.ai_operations o
    JOIN app.chat_turns t ON t.operation_id=o.id WHERE o.id=(v_result->>'operation_id')::uuid;
  RETURN v_result;
END; $$;
REVOKE ALL ON FUNCTION public.admit_chat_turn(text,uuid,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.admit_chat_turn(text,uuid,text,text,text) TO service_role;
