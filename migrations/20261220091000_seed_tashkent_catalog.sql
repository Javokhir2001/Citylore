-- Original summary based on Uzbekistan's official tourism portal.
-- Square / initial map center from the official page's embedded map:
-- https://uzbekistan.travel/en/o/sqvare-of-amir-temur/
-- Embedded map center: !2d69.2795927!3d41.3111391 (square-level, not an entrance).
INSERT INTO public.cities(id,name,center,default_zoom,status)
VALUES('tashkent','Tashkent',extensions.ST_SetSRID(extensions.ST_MakePoint(69.2795927,41.3111391),4326)::extensions.geography,14,'active')
ON CONFLICT(id) DO NOTHING;
INSERT INTO public.pois(id,city_id,name,name_local,category,location,hook,story,facts,sources,status,story_only)
VALUES('8a9db2e0-2001-4a01-8a01-000000000001','tashkent','Amir Temur Square','Amir Temur xiyoboni','landmark',
 extensions.ST_SetSRID(extensions.ST_MakePoint(69.2795927,41.3111391),4326)::extensions.geography,
 'A bronze horseman and a motto in four languages at the heart of Tashkent.',
 'Amir Temur Square brings a story of statehood into the centre of Tashkent. Its bronze equestrian monument depicts Amir Temur as a ruler and statesman, without a weapon in his hands. Sculptors Kamol and Ilkhom Dzhabbarov gave the figure royal military dress. The monument carries the motto “Strength is in justice” in four languages. Next to the square, the State Museum of the Temurids’ History offers another way into the dynasty’s story. The official tourism portal records that the museum opened on October 18, 1996. Start with the monument’s details, then decide which part of this history you want to explore further.',
 '["The monument is the work of Kamol and Ilkhom Dzhabbarov.","The motto appears in four languages.","The State Museum of the Temurids’ History is next to the square."]'::jsonb,
 '[{"title":"Uzbekistan Travel — Amir Temur Square (story and map centre)","url":"https://uzbekistan.travel/en/o/sqvare-of-amir-temur/"}]'::jsonb,
 'published',false)
ON CONFLICT(id) DO NOTHING;
