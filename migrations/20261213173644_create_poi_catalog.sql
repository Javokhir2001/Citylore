-- First canonical application migration. No platform auth schemas are created.
-- Amplify applies each migration transactionally; the test harness does likewise.
CREATE EXTENSION IF NOT EXISTS "postgis" WITH SCHEMA public CASCADE;
CREATE EXTENSION IF NOT EXISTS "vector" WITH SCHEMA public CASCADE;

CREATE TABLE public.pois (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  city_slug text NOT NULL,
  location public.geography(Point, 4326) NOT NULL,
  published_at timestamptz
);

CREATE INDEX pois_location_gist ON public.pois USING gist (location);
ALTER TABLE public.pois ENABLE ROW LEVEL SECURITY;
CREATE POLICY pois_read_published ON public.pois FOR SELECT
  TO anon, authenticated USING (published_at <= now());

REVOKE ALL ON public.pois FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT ON public.pois TO anon, authenticated;
