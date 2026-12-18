-- Canonical conversation/message schema; close messages <-> operations cycle last.
CREATE TABLE public.conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id text NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title text,
  last_message_at timestamptz,
  UNIQUE(id,owner_id)
);
CREATE TABLE public.messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL,
  owner_id text NOT NULL,
  role text NOT NULL CHECK(role IN ('user','assistant')),
  content text NOT NULL,
  poi_id uuid REFERENCES public.pois(id) ON DELETE SET NULL,
  poi_name_snapshot text,
  photo_s3_key text,
  audio_s3_key text,
  operation_id uuid REFERENCES app.ai_operations(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY(conversation_id,owner_id) REFERENCES public.conversations(id,owner_id) ON DELETE CASCADE
);
CREATE INDEX messages_conv_idx ON public.messages(conversation_id,created_at);
CREATE INDEX messages_operation_idx ON public.messages(operation_id) WHERE operation_id IS NOT NULL;
ALTER TABLE app.ai_operations ADD COLUMN result_message_id uuid UNIQUE REFERENCES public.messages(id) ON DELETE SET NULL;
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
CREATE POLICY conversations_read_own ON public.conversations FOR SELECT TO authenticated
  USING(owner_id=(SELECT auth.uid()));
CREATE POLICY messages_read_own ON public.messages FOR SELECT TO authenticated
  USING(owner_id=(SELECT auth.uid()));
REVOKE ALL ON public.conversations,public.messages FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.conversations,public.messages TO authenticated;

-- Bind context at admission, never from a late result supplied after execution.
ALTER TABLE app.ai_operations ADD COLUMN conversation_id uuid REFERENCES public.conversations(id);
CREATE FUNCTION public.begin_ai_conversation_operation(
  p_subject text,p_action text,p_idem_key text,p_fingerprint text,p_conversation_id uuid
) RETURNS TABLE(operation_id uuid,status text,balance integer,replay boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_admission record;
  v_conversation uuid;
BEGIN
  IF p_subject IS NULL OR pg_catalog.btrim(p_subject)='' OR p_conversation_id IS NULL THEN
    RAISE EXCEPTION 'INVALID_ARGUMENTS';
  END IF;
  IF p_action IS NULL OR p_action NOT IN ('chat_message','photo_id') THEN RAISE EXCEPTION 'UNSUPPORTED_ACTION'; END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_subject,42));
  IF EXISTS(SELECT 1 FROM app.deleted_subjects d WHERE d.subject=p_subject) THEN RAISE EXCEPTION 'ACCOUNT_DELETING'; END IF;
  PERFORM 1 FROM public.conversations c WHERE c.id=p_conversation_id AND c.owner_id=p_subject;
  IF NOT FOUND THEN RAISE EXCEPTION 'CONVERSATION_NOT_FOUND'; END IF;
  SELECT * INTO v_admission FROM public.begin_ai_operation(p_subject,p_action,p_idem_key,p_fingerprint);
  SELECT o.conversation_id INTO v_conversation FROM app.ai_operations o WHERE o.id=v_admission.operation_id FOR UPDATE;
  IF v_admission.replay THEN
    IF v_conversation IS DISTINCT FROM p_conversation_id THEN RAISE EXCEPTION 'OPERATION_CONTEXT_MISMATCH'; END IF;
  ELSE
    UPDATE app.ai_operations o SET conversation_id=p_conversation_id WHERE o.id=v_admission.operation_id;
  END IF;
  RETURN QUERY SELECT v_admission.operation_id,v_admission.status,v_admission.balance,v_admission.replay;
END;
$$;
REVOKE ALL ON FUNCTION public.begin_ai_conversation_operation(text,text,text,text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.begin_ai_conversation_operation(text,text,text,text,uuid) TO service_role;

CREATE FUNCTION public.finalize_ai_operation(p_operation_id uuid,p_new_status text,p_result_msg jsonb DEFAULT NULL)
RETURNS TABLE(operation_id uuid,status text,result_message_id uuid,replay boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_subject text;
  v_op app.ai_operations;
  v_conversation uuid;
  v_message public.messages;
BEGIN
  IF p_operation_id IS NULL OR p_new_status IS NULL OR p_new_status NOT IN ('succeeded','failed') THEN
    RAISE EXCEPTION 'INVALID_ARGUMENTS';
  END IF;
  IF p_new_status='failed' THEN
    IF p_result_msg IS NOT NULL THEN RAISE EXCEPTION 'INVALID_ARGUMENTS'; END IF;
  ELSE
    IF p_result_msg IS NULL OR pg_catalog.jsonb_typeof(p_result_msg) IS DISTINCT FROM 'object' THEN
      RAISE EXCEPTION 'INVALID_ARGUMENTS';
    END IF;
    IF pg_catalog.jsonb_typeof(p_result_msg->'conversation_id') IS DISTINCT FROM 'string'
      OR pg_catalog.jsonb_typeof(p_result_msg->'content') IS DISTINCT FROM 'string'
      OR pg_catalog.btrim(p_result_msg->>'content', E' \t\n\r\f' || pg_catalog.chr(11))=''
      OR pg_catalog.length(p_result_msg->>'content')>32000
      OR EXISTS(SELECT 1 FROM pg_catalog.jsonb_object_keys(p_result_msg) k WHERE k NOT IN ('conversation_id','content')) THEN
      RAISE EXCEPTION 'INVALID_ARGUMENTS';
    END IF;
    BEGIN
      v_conversation:=(p_result_msg->>'conversation_id')::uuid;
    EXCEPTION WHEN invalid_text_representation THEN RAISE EXCEPTION 'INVALID_ARGUMENTS'; END;
  END IF;
  SELECT o.owner_id INTO v_subject FROM app.ai_operations o WHERE o.id=p_operation_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'OPERATION_NOT_FOUND'; END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_subject,42));
  IF EXISTS(SELECT 1 FROM app.deleted_subjects d WHERE d.subject=v_subject) THEN RAISE EXCEPTION 'ACCOUNT_DELETING'; END IF;
  PERFORM 1 FROM public.profiles p WHERE p.id=v_subject FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'OPERATION_NOT_FOUND'; END IF;
  SELECT o.* INTO v_op FROM app.ai_operations o WHERE o.id=p_operation_id AND o.owner_id=v_subject FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'OPERATION_NOT_FOUND'; END IF;
  IF p_new_status='failed' THEN v_conversation:=v_op.conversation_id; END IF;
  IF v_op.conversation_id IS NULL OR v_op.conversation_id IS DISTINCT FROM v_conversation THEN
    RAISE EXCEPTION 'OPERATION_CONTEXT_MISMATCH';
  END IF;
  IF v_op.status='succeeded' THEN
    SELECT m.* INTO v_message FROM public.messages m WHERE m.id=v_op.result_message_id
      AND m.operation_id=v_op.id AND m.owner_id=v_subject AND m.conversation_id=v_op.conversation_id AND m.role='assistant';
    IF NOT FOUND THEN RAISE EXCEPTION 'FINALIZATION_INTEGRITY_ERROR'; END IF;
  ELSIF v_op.result_message_id IS NOT NULL THEN
    RAISE EXCEPTION 'FINALIZATION_INTEGRITY_ERROR';
  END IF;
  IF EXISTS(SELECT 1 FROM public.messages m WHERE m.operation_id=v_op.id AND m.role='assistant'
    AND (v_op.result_message_id IS NULL OR m.id<>v_op.result_message_id)) THEN
    RAISE EXCEPTION 'FINALIZATION_INTEGRITY_ERROR';
  END IF;
  IF v_op.status <> 'pending' THEN
    RETURN QUERY SELECT v_op.id,v_op.status,v_op.result_message_id,true;
    RETURN;
  END IF;
  PERFORM 1 FROM public.conversations c WHERE c.id=v_conversation AND c.owner_id=v_subject FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'CONVERSATION_NOT_FOUND'; END IF;
  IF p_new_status='failed' THEN
    UPDATE app.ai_operations o SET status='failed',updated_at=pg_catalog.now() WHERE o.id=v_op.id;
    RETURN QUERY SELECT v_op.id,'failed'::text,NULL::uuid,false;
    RETURN;
  END IF;
  INSERT INTO public.messages(conversation_id,owner_id,role,content,operation_id)
    VALUES(v_conversation,v_subject,'assistant',p_result_msg->>'content',v_op.id) RETURNING * INTO v_message;
  UPDATE public.conversations c SET last_message_at=GREATEST(c.last_message_at,v_message.created_at) WHERE c.id=v_conversation;
  UPDATE app.ai_operations o SET status='succeeded',result_message_id=v_message.id,updated_at=pg_catalog.now() WHERE o.id=v_op.id;
  RETURN QUERY SELECT v_op.id,'succeeded'::text,v_message.id,false;
END;
$$;
REVOKE ALL ON FUNCTION public.finalize_ai_operation(uuid,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_ai_operation(uuid,text,jsonb) TO service_role;
