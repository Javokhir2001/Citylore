-- Profile bootstrap and its canonical ledger dependencies (docs/03-data-model.md).
CREATE TABLE public.profiles (
  id text PRIMARY KEY,
  email text NOT NULL,
  display_name text,
  language text NOT NULL DEFAULT 'en' CHECK (language IN ('en','ru','uz')),
  role text NOT NULL DEFAULT 'user' CHECK (role IN ('user','admin','demo')),
  credit_balance integer NOT NULL DEFAULT 0 CHECK (credit_balance >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER profiles_touch_updated_at BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY profiles_read_own ON public.profiles FOR SELECT TO authenticated
  USING (id = (SELECT auth.uid()));
CREATE POLICY profiles_update_preferences ON public.profiles FOR UPDATE TO authenticated
  USING (id = (SELECT auth.uid()) AND role <> 'demo')
  WITH CHECK (id = (SELECT auth.uid()) AND role <> 'demo');
REVOKE ALL ON public.profiles FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.profiles TO authenticated;
GRANT UPDATE (display_name,language) ON public.profiles TO authenticated;

CREATE TABLE app.deleted_subjects (
  subject text PRIMARY KEY,
  requested_at timestamptz NOT NULL DEFAULT now(),
  state text NOT NULL DEFAULT 'draining' CHECK (state IN ('draining','cleaned','done')),
  cleanup_manifest jsonb NOT NULL DEFAULT '{}'
);
ALTER TABLE app.deleted_subjects ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON app.deleted_subjects FROM PUBLIC, anon, authenticated;

-- The result-message FK is added with the messages migration, in the order
-- already specified by the design. No admission/provider execution is exposed.
CREATE TABLE app.ai_operations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id text NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  action text NOT NULL,
  idempotency_key text NOT NULL,
  payload_fingerprint text NOT NULL,
  credits_charged integer NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','succeeded','failed','refunded')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner_id,idempotency_key)
);
ALTER TABLE app.ai_operations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON app.ai_operations FROM PUBLIC, anon, authenticated;

CREATE TABLE public.credit_entries (
  id text PRIMARY KEY,
  owner_id text NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  delta integer NOT NULL CHECK (delta <> 0),
  reason text NOT NULL CHECK (reason IN
    ('signup_grant','chat_message','photo_id','narration','demo_topup','refund','purchase')),
  operation_id uuid REFERENCES app.ai_operations(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((reason IN ('signup_grant','demo_topup','refund','purchase')) = (delta > 0))
);
CREATE INDEX credit_entries_owner_idx ON public.credit_entries (owner_id,created_at DESC);
ALTER TABLE public.credit_entries ENABLE ROW LEVEL SECURITY;
CREATE POLICY credit_entries_read_own ON public.credit_entries FOR SELECT TO authenticated
  USING (owner_id = (SELECT auth.uid()));
REVOKE ALL ON public.credit_entries FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.credit_entries TO authenticated;

CREATE TABLE app.action_prices (
  action text PRIMARY KEY,
  credits integer NOT NULL CHECK (credits > 0)
);
ALTER TABLE app.action_prices ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON app.action_prices FROM PUBLIC, anon, authenticated;
INSERT INTO app.action_prices (action,credits) VALUES
  ('chat_message',1),('photo_id',2),('narration',1);

CREATE FUNCTION public.ensure_profile() RETURNS public.profiles
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_subject text;
  v_email text;
  v_profile public.profiles;
BEGIN
  v_subject := auth.uid();
  IF v_subject IS NULL OR pg_catalog.btrim(v_subject) = '' THEN
    RAISE EXCEPTION 'UNAUTHENTICATED';
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_subject,42));
  IF EXISTS (SELECT 1 FROM app.deleted_subjects WHERE subject=v_subject) THEN
    RAISE EXCEPTION 'ACCOUNT_DELETING';
  END IF;
  SELECT * INTO v_profile FROM public.profiles WHERE id=v_subject FOR UPDATE;
  IF NOT FOUND THEN
    SELECT email INTO v_email FROM auth."user" WHERE id=v_subject;
    IF NOT FOUND OR v_email IS NULL OR pg_catalog.btrim(v_email) = '' THEN
      RAISE EXCEPTION 'IDENTITY_EMAIL_UNAVAILABLE';
    END IF;
    INSERT INTO public.profiles (id,email) VALUES (v_subject,v_email)
      RETURNING * INTO v_profile;
  END IF;
  INSERT INTO public.credit_entries (id,owner_id,delta,reason)
    VALUES ('SIGNUP#'||v_subject,v_subject,20,'signup_grant')
    ON CONFLICT (id) DO NOTHING;
  IF FOUND THEN
    UPDATE public.profiles SET credit_balance=credit_balance+20 WHERE id=v_subject
      RETURNING * INTO v_profile;
  END IF;
  RETURN v_profile;
END;
$$;
REVOKE ALL ON FUNCTION public.ensure_profile() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ensure_profile() TO authenticated;
