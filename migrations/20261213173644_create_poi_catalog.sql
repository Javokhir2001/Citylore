-- Initial catalog baseline from docs/03-data-model.md.
CREATE EXTENSION IF NOT EXISTS "postgis" WITH SCHEMA extensions CASCADE;
CREATE EXTENSION IF NOT EXISTS "vector" WITH SCHEMA extensions CASCADE;

CREATE SCHEMA app;
REVOKE ALL ON SCHEMA app FROM PUBLIC, anon, authenticated;
CREATE FUNCTION app.touch_updated_at() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  NEW.updated_at := pg_catalog.now();
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION app.touch_updated_at() FROM PUBLIC, anon, authenticated;

CREATE TABLE public.cities (
  id text PRIMARY KEY,
  name text NOT NULL,
  center extensions.geography(Point, 4326) NOT NULL,
  default_zoom integer NOT NULL DEFAULT 13,
  status text NOT NULL DEFAULT 'active'
);
ALTER TABLE public.cities ENABLE ROW LEVEL SECURITY;
CREATE POLICY cities_read_active ON public.cities FOR SELECT
  TO authenticated USING (status = 'active');
REVOKE ALL ON public.cities FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.cities TO authenticated;

CREATE TABLE public.pois (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  city_id text NOT NULL REFERENCES public.cities(id),
  name text NOT NULL,
  name_local text,
  category text NOT NULL CHECK (category IN
    ('landmark', 'mosaic', 'bazaar', 'museum', 'metro', 'street', 'other')),
  location extensions.geography(Point, 4326) NOT NULL,
  hook text NOT NULL,
  story text NOT NULL,
  story_draft text,
  facts jsonb NOT NULL DEFAULT '[]',
  sources jsonb NOT NULL DEFAULT '[]',
  story_only boolean NOT NULL DEFAULT false,
  hero_photo_key text,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX pois_location_gix ON public.pois USING gist (location);
CREATE TRIGGER pois_touch_updated_at BEFORE UPDATE ON public.pois
  FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();
ALTER TABLE public.pois ENABLE ROW LEVEL SECURITY;
CREATE POLICY pois_read_published ON public.pois FOR SELECT
  TO authenticated USING (status = 'published');
REVOKE ALL ON public.pois FROM PUBLIC, anon, authenticated;
-- Row security does not hide columns: drafts are excluded from client grants.
GRANT SELECT (id, city_id, name, name_local, category, location, hook, story,
  facts, sources, story_only, hero_photo_key, status, version, created_at, updated_at)
  ON public.pois TO authenticated;

CREATE TABLE public.poi_photos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  poi_id uuid NOT NULL REFERENCES public.pois(id) ON DELETE CASCADE,
  s3_key text NOT NULL UNIQUE,
  license text NOT NULL DEFAULT 'own',
  embedding extensions.vector(1024),
  embedding_model text,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'ready', 'failed', 'deleting')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (status <> 'ready' OR (embedding IS NOT NULL AND embedding_model IS NOT NULL))
);
CREATE INDEX poi_photos_poi_idx ON public.poi_photos (poi_id);
ALTER TABLE public.poi_photos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.poi_photos FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA public TO authenticated;
