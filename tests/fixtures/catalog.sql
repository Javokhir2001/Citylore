-- Synthetic fixtures only; these are not factual landmark/history records.
INSERT INTO public.cities (id,name,center,status) VALUES
  ('test-city','Synthetic active city',extensions.ST_GeogFromText('SRID=4326;POINT(69.24 41.3)'),'active'),
  ('inactive-city','Synthetic inactive city',extensions.ST_GeogFromText('SRID=4326;POINT(70 42)'),'inactive');
INSERT INTO public.pois
  (id,city_id,name,category,location,hook,story,story_draft,story_only,status) VALUES
  ('00000000-0000-4000-8000-000000000001','test-city','Center','landmark',
    extensions.ST_GeogFromText('SRID=4326;POINT(69.240 41.300)'), 'Synthetic hook','Synthetic live story','Unfinished synthetic draft',true,'published'),
  ('00000000-0000-4000-8000-000000000002','test-city','Nearby','museum',
    extensions.ST_GeogFromText('SRID=4326;POINT(69.241 41.300)'), 'Synthetic hook','Synthetic live story',NULL,true,'published'),
  ('00000000-0000-4000-8000-000000000003','test-city','Far','street',
    extensions.ST_GeogFromText('SRID=4326;POINT(70.000 41.300)'), 'Synthetic hook','Synthetic live story',NULL,true,'published'),
  ('00000000-0000-4000-8000-000000000004','test-city','Draft','other',
    extensions.ST_GeogFromText('SRID=4326;POINT(69.240 41.300)'), 'Synthetic hook','Unpublished synthetic story',NULL,false,'draft');
