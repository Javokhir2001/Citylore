-- Bounded public catalog RPC. SECURITY INVOKER preserves caller RLS.
CREATE FUNCTION public.nearby_pois(
  _latitude double precision,
  _longitude double precision,
  _radius_m integer DEFAULT 1000,
  _limit integer DEFAULT 20
)
RETURNS TABLE (
  id uuid, name text, city_id text, category text, hook text, distance_m double precision
)
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  _origin extensions.geography;
BEGIN
  IF _latitude IS NULL OR NOT (_latitude BETWEEN -90 AND 90)
     OR _longitude IS NULL OR NOT (_longitude BETWEEN -180 AND 180)
     OR _radius_m IS NULL OR NOT (_radius_m BETWEEN 1 AND 5000)
     OR _limit IS NULL OR NOT (_limit BETWEEN 1 AND 50) THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'INVALID_NEARBY_QUERY';
  END IF;
  _origin := extensions.ST_SetSRID(extensions.ST_MakePoint(_longitude, _latitude), 4326)::extensions.geography;
  RETURN QUERY
    SELECT p.id, p.name, p.city_id, p.category, p.hook,
      extensions.ST_Distance(p.location, _origin)
    FROM public.pois AS p
    JOIN public.cities AS c ON c.id = p.city_id
    WHERE extensions.ST_DWithin(p.location, _origin, _radius_m)
    ORDER BY extensions.ST_Distance(p.location, _origin), p.id
    LIMIT _limit;
END;
$$;
REVOKE ALL ON FUNCTION public.nearby_pois(double precision, double precision, integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.nearby_pois(double precision, double precision, integer, integer) TO authenticated;
