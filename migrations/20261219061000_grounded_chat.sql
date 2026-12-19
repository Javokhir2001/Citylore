-- Grounded text-chat vertical slice. Existing applied migrations stay immutable.
ALTER TABLE public.conversations ADD COLUMN poi_id uuid REFERENCES public.pois(id);
ALTER TABLE public.conversations ADD COLUMN created_at timestamptz NOT NULL DEFAULT now();
CREATE FUNCTION public.create_chat_conversation(p_subject text,p_poi_id uuid,p_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_poi public.pois; v_conv public.conversations;
BEGIN
  IF p_subject IS NULL OR btrim(p_subject)='' OR p_id IS NULL OR p_poi_id IS NULL THEN RAISE EXCEPTION 'INVALID_ARGUMENTS'; END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_subject,42));
  IF EXISTS(SELECT 1 FROM app.deleted_subjects WHERE subject=p_subject) THEN RAISE EXCEPTION 'ACCOUNT_DELETING'; END IF;
  SELECT * INTO v_poi FROM public.pois p WHERE p.id=p_poi_id AND p.status='published'
    AND EXISTS(SELECT 1 FROM public.cities c WHERE c.id=p.city_id AND c.status='active');
  IF NOT FOUND THEN RAISE EXCEPTION 'POI_NOT_FOUND'; END IF;
  SELECT * INTO v_conv FROM public.conversations WHERE id=p_id;
  IF FOUND THEN
    IF v_conv.owner_id<>p_subject OR v_conv.poi_id IS DISTINCT FROM p_poi_id THEN RAISE EXCEPTION 'CONVERSATION_NOT_FOUND'; END IF;
  ELSE
    INSERT INTO public.conversations(id,owner_id,title,poi_id) VALUES(p_id,p_subject,left(v_poi.name,120),p_poi_id) RETURNING * INTO v_conv;
  END IF;
  RETURN jsonb_build_object('id',v_conv.id,'poi_id',v_conv.poi_id,'title',v_conv.title);
END; $$;
REVOKE ALL ON FUNCTION public.create_chat_conversation(text,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.create_chat_conversation(text,uuid,uuid) TO service_role;
CREATE FUNCTION public.chat_history(p_subject text,p_conversation_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_conv public.conversations; v_messages jsonb;
BEGIN
  IF EXISTS(SELECT 1 FROM app.deleted_subjects WHERE subject=p_subject) THEN RAISE EXCEPTION 'ACCOUNT_DELETING'; END IF;
  SELECT * INTO v_conv FROM public.conversations WHERE id=p_conversation_id AND owner_id=p_subject;
  IF NOT FOUND THEN RAISE EXCEPTION 'CONVERSATION_NOT_FOUND'; END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(m) ORDER BY m.created_at,m.id),'[]') INTO v_messages FROM (
    SELECT id,role,content,created_at,operation_id,
      (SELECT t.context->'poi'->'sources' FROM app.chat_turns t WHERE t.operation_id=public.messages.operation_id) AS sources
      FROM public.messages WHERE conversation_id=p_conversation_id AND owner_id=p_subject
      ORDER BY created_at DESC,id DESC LIMIT 100
  ) m;
  RETURN jsonb_build_object('conversation',jsonb_build_object('id',v_conv.id,'poi_id',v_conv.poi_id,'title',v_conv.title),'messages',v_messages,
    'pending_key',(SELECT idempotency_key FROM app.ai_operations WHERE conversation_id=p_conversation_id AND owner_id=p_subject AND status='pending' ORDER BY created_at DESC LIMIT 1));
END; $$;
REVOKE ALL ON FUNCTION public.chat_history(text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.chat_history(text,uuid) TO service_role;

-- Disabled by default. Operators enable only after model access and budget approval.
CREATE TABLE app.ai_runtime_config (
  singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
  disabled boolean NOT NULL DEFAULT true,
  daily_cap integer NOT NULL DEFAULT 2000 CHECK(daily_cap BETWEEN 1 AND 2000),
  attempts_per_minute integer NOT NULL DEFAULT 6 CHECK(attempts_per_minute BETWEEN 1 AND 10)
);
INSERT INTO app.ai_runtime_config DEFAULT VALUES;
CREATE TABLE app.provider_budget (
  day date PRIMARY KEY,
  reserved_units integer NOT NULL CHECK(reserved_units>=0),
  cap_units integer NOT NULL CHECK(cap_units BETWEEN 1 AND 2000)
);
CREATE TABLE app.chat_turns (
  operation_id uuid PRIMARY KEY REFERENCES app.ai_operations(id) ON DELETE CASCADE,
  context jsonb NOT NULL,
  expires_at timestamptz NOT NULL
);
ALTER TABLE app.ai_runtime_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.provider_budget ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.chat_turns ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON app.ai_runtime_config,app.provider_budget,app.chat_turns FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.admit_chat_turn(p_subject text,p_conversation_id uuid,p_key text,p_fingerprint text,p_question text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_op app.ai_operations; v_conv public.conversations; v_poi public.pois; v_config app.ai_runtime_config;
  v_admission record; v_context jsonb; v_history jsonb; v_day date; v_count integer; v_stale record;
BEGIN
  IF p_question IS NULL OR btrim(p_question,E' \t\n\r\f'||chr(11))='' OR octet_length(p_question)>4000
    OR p_key IS NULL OR p_key !~ '^[A-Za-z0-9_-]{16,100}$' OR p_fingerprint IS NULL OR length(p_fingerprint)>200
    OR p_subject IS NULL OR btrim(p_subject)='' THEN RAISE EXCEPTION 'INVALID_ARGUMENTS'; END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_subject,42));
  IF EXISTS(SELECT 1 FROM app.deleted_subjects WHERE subject=p_subject) THEN RAISE EXCEPTION 'ACCOUNT_DELETING'; END IF;
  SELECT * INTO v_conv FROM public.conversations WHERE id=p_conversation_id AND owner_id=p_subject FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'CONVERSATION_NOT_FOUND'; END IF;
  -- Terminal replay is available even with inference disabled or the catalog changed.
  SELECT * INTO v_op FROM app.ai_operations WHERE owner_id=p_subject AND idempotency_key=p_key;
  IF FOUND THEN
    IF v_op.action<>'chat_message' OR v_op.conversation_id IS DISTINCT FROM p_conversation_id
      OR v_op.payload_fingerprint<>p_fingerprint THEN RAISE EXCEPTION 'IDEMPOTENCY_KEY_REUSED'; END IF;
    RETURN jsonb_build_object('operation_id',v_op.id,'status',v_op.status,'replay',true);
  END IF;
  -- The same subject lock serializes expiry/refund against success finalization.
  FOR v_stale IN SELECT o.id FROM app.ai_operations o JOIN app.chat_turns t ON t.operation_id=o.id
    WHERE o.owner_id=p_subject AND o.status='pending' AND t.expires_at<clock_timestamp()
  LOOP PERFORM public.refund_ai_operation(v_stale.id); END LOOP;
  IF EXISTS(SELECT 1 FROM app.ai_operations WHERE conversation_id=p_conversation_id AND status='pending') THEN RAISE EXCEPTION 'TURN_PENDING'; END IF;
  SELECT * INTO v_config FROM app.ai_runtime_config WHERE singleton=true FOR SHARE;
  IF NOT FOUND OR v_config.disabled THEN RAISE EXCEPTION 'AI_DISABLED'; END IF;
  SELECT count(*) INTO v_count FROM app.ai_operations WHERE owner_id=p_subject AND created_at>clock_timestamp()-interval '1 minute';
  IF v_count>=v_config.attempts_per_minute THEN RAISE EXCEPTION 'RATE_LIMITED'; END IF;
  SELECT * INTO v_poi FROM public.pois p WHERE id=v_conv.poi_id AND status='published'
    AND EXISTS(SELECT 1 FROM public.cities c WHERE c.id=p.city_id AND c.status='active');
  IF NOT FOUND THEN RAISE EXCEPTION 'POI_NOT_FOUND'; END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(m) ORDER BY m.created_at,m.id),'[]') INTO v_history FROM (
    SELECT role,left(content,2000) AS content,created_at,id FROM public.messages WHERE conversation_id=p_conversation_id AND owner_id=p_subject
      ORDER BY created_at DESC,id DESC LIMIT 10
  ) m;
  v_context:=jsonb_build_object('question',p_question,'poi',jsonb_build_object('id',v_poi.id,'name',left(v_poi.name,200),
    'version',v_poi.version,'story',left(v_poi.story,6000),'facts',left(v_poi.facts::text,2000),
    'sources',(SELECT coalesce(jsonb_agg(jsonb_build_object('url',left(s->>'url',2048),'title',left(s->>'title',160))),'[]')
      FROM (SELECT value s FROM jsonb_array_elements(CASE WHEN jsonb_typeof(v_poi.sources)='array' THEN v_poi.sources ELSE '[]' END) LIMIT 10) bounded_sources)),
    'history',v_history);
  v_day:=(clock_timestamp() AT TIME ZONE 'UTC')::date;
  INSERT INTO app.provider_budget(day,reserved_units,cap_units) VALUES(v_day,0,v_config.daily_cap) ON CONFLICT(day) DO NOTHING;
  UPDATE app.provider_budget SET reserved_units=reserved_units+1,cap_units=LEAST(cap_units,v_config.daily_cap)
    WHERE day=v_day AND reserved_units+1<=LEAST(cap_units,v_config.daily_cap);
  IF NOT FOUND THEN RAISE EXCEPTION 'PROVIDER_BUDGET_EXHAUSTED'; END IF;
  SELECT * INTO v_admission FROM public.begin_ai_conversation_operation(p_subject,'chat_message',p_key,p_fingerprint,p_conversation_id);
  INSERT INTO app.chat_turns(operation_id,context,expires_at) VALUES(v_admission.operation_id,v_context,clock_timestamp()+interval '45 seconds');
  INSERT INTO public.messages(conversation_id,owner_id,role,content,poi_id,poi_name_snapshot,operation_id)
    VALUES(p_conversation_id,p_subject,'user',p_question,v_poi.id,v_poi.name,v_admission.operation_id);
  RETURN jsonb_build_object('operation_id',v_admission.operation_id,'status',v_admission.status,'replay',false,'context',v_context);
END; $$;
REVOKE ALL ON FUNCTION public.admit_chat_turn(text,uuid,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.admit_chat_turn(text,uuid,text,text,text) TO service_role;

CREATE FUNCTION public.chat_operation(p_subject text,p_key text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_op app.ai_operations; v_message jsonb;
BEGIN
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_subject,42));
  IF EXISTS(SELECT 1 FROM app.deleted_subjects WHERE subject=p_subject) THEN RAISE EXCEPTION 'ACCOUNT_DELETING'; END IF;
  SELECT * INTO v_op FROM app.ai_operations WHERE owner_id=p_subject AND idempotency_key=p_key AND action='chat_message';
  IF NOT FOUND THEN RAISE EXCEPTION 'OPERATION_NOT_FOUND'; END IF;
  IF v_op.status='pending' AND EXISTS(SELECT 1 FROM app.chat_turns WHERE operation_id=v_op.id AND expires_at<clock_timestamp()) THEN
    PERFORM public.refund_ai_operation(v_op.id);
    SELECT * INTO v_op FROM app.ai_operations WHERE id=v_op.id;
  END IF;
  IF v_op.status='succeeded' THEN
    SELECT jsonb_build_object('id',id,'content',content) INTO v_message FROM public.messages
      WHERE id=v_op.result_message_id AND operation_id=v_op.id AND owner_id=p_subject AND role='assistant' AND conversation_id=v_op.conversation_id;
    IF v_message IS NULL THEN RAISE EXCEPTION 'FINALIZATION_INTEGRITY_ERROR'; END IF;
  END IF;
  RETURN jsonb_build_object('operation_id',v_op.id,'conversation_id',v_op.conversation_id,'status',v_op.status,'message',v_message);
END; $$;
REVOKE ALL ON FUNCTION public.chat_operation(text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.chat_operation(text,text) TO service_role;

CREATE FUNCTION public.chat_conversations(p_subject text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF EXISTS(SELECT 1 FROM app.deleted_subjects WHERE subject=p_subject) THEN RAISE EXCEPTION 'ACCOUNT_DELETING'; END IF;
  RETURN (SELECT coalesce(jsonb_agg(to_jsonb(c) ORDER BY c.updated DESC,c.id),'[]') FROM (
    SELECT id,title,poi_id,coalesce(last_message_at,created_at) AS updated FROM public.conversations
    WHERE owner_id=p_subject ORDER BY coalesce(last_message_at,created_at) DESC,id LIMIT 30
  ) c);
END; $$;
REVOKE ALL ON FUNCTION public.chat_conversations(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.chat_conversations(text) TO service_role;
