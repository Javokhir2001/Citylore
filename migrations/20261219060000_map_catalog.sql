-- Additive map projection. Older applied migration bytes remain unchanged.
-- Publication includes the city's state for direct reads and all invoker RPCs.
ALTER POLICY pois_read_published ON public.pois
  USING (status = 'published' AND EXISTS (
    SELECT 1 FROM public.cities c WHERE c.id = city_id AND c.status = 'active'
  ));

CREATE FUNCTION public.map_cities()
RETURNS TABLE (id text, name text, longitude double precision, latitude double precision, default_zoom integer)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT c.id, c.name, extensions.ST_X(c.center::extensions.geometry),
    extensions.ST_Y(c.center::extensions.geometry), c.default_zoom
  FROM public.cities c WHERE c.status = 'active' ORDER BY c.id LIMIT 20;
$$;

CREATE FUNCTION public.map_pois(p_city_id text)
RETURNS TABLE (id uuid, city_id text, name text, name_local text, category text, hook text,
  longitude double precision, latitude double precision)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT p.id, p.city_id, p.name, p.name_local, p.category, p.hook,
    extensions.ST_X(p.location::extensions.geometry), extensions.ST_Y(p.location::extensions.geometry)
  FROM public.pois p JOIN public.cities c ON c.id = p.city_id
  WHERE c.status = 'active' AND p.status = 'published' AND p.city_id = p_city_id
  ORDER BY p.id LIMIT 100;
$$;

CREATE FUNCTION public.map_poi_detail(p_poi_id uuid)
RETURNS TABLE (id uuid, city_id text, name text, name_local text, category text, hook text,
  longitude double precision, latitude double precision, story text, sources jsonb)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT p.id, p.city_id, p.name, p.name_local, p.category, p.hook,
    extensions.ST_X(p.location::extensions.geometry), extensions.ST_Y(p.location::extensions.geometry), p.story, p.sources
  FROM public.pois p JOIN public.cities c ON c.id = p.city_id
  WHERE c.status = 'active' AND p.status = 'published' AND p.id = p_poi_id LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.map_cities(), public.map_pois(text), public.map_poi_detail(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.map_cities(), public.map_pois(text), public.map_poi_detail(uuid) TO authenticated;
