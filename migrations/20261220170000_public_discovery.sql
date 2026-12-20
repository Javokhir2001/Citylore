-- Public discovery is an explicit read-only contract, not a privileged proxy.
-- Invoker RPCs retain their 20-city / 100-marker / one-detail bounds.
CREATE POLICY cities_public_active ON public.cities FOR SELECT TO anon
  USING (status = 'active');
CREATE POLICY pois_public_published ON public.pois FOR SELECT TO anon
  USING (status = 'published' AND EXISTS (
    SELECT 1 FROM public.cities c WHERE c.id = city_id AND c.status = 'active'
  ));
GRANT USAGE ON SCHEMA public, extensions TO anon;
-- RLS filters rows; column grants separately exclude drafts, operational
-- metadata, photos, embeddings and every identity-owned relation.
GRANT SELECT (id,name,center,default_zoom,status) ON public.cities TO anon;
GRANT SELECT (id,city_id,name,name_local,category,hook,location,story,sources,status)
  ON public.pois TO anon;
GRANT EXECUTE ON FUNCTION public.map_cities(), public.map_pois(text),
  public.map_poi_detail(uuid) TO anon;
-- No write, nearby-search, profile-bootstrap, conversation or credit grants.
