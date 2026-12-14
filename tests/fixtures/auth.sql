-- Test-only managed-auth substitute. This does not validate hosted JWT/auth flows.
-- Never apply this file as an application migration.
CREATE SCHEMA auth;
CREATE TABLE auth."user" (id text PRIMARY KEY, email text);
CREATE FUNCTION auth.uid() RETURNS text LANGUAGE sql STABLE
SET search_path = '' AS $$
  SELECT nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '');
$$;
REVOKE ALL ON SCHEMA auth FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE auth."user" FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION auth.uid() FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA auth TO authenticated;
GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated;
INSERT INTO auth."user" (id,email) VALUES
  ('owner-a','trusted-a@example.test'),
  ('owner-b','trusted-b@example.test'),
  ('race-subject','race@example.test'),
  ('rollback-subject','rollback@example.test'),
  ('deleting-subject','deleting@example.test'),
  ('no-email',NULL);
