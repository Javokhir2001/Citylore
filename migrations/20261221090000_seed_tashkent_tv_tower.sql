-- Original editorial summary of the official tourism portal, not copied prose.
-- Facts: https://uzbekistan.travel/en/o/tashkent-tv-tower/
-- Location: that page's linked Google Maps feature CID 6046155356754967463.
-- Resolved feature fields !8m2!3d41.345569!4d69.284603; visually checked pin
-- on the triangular tower footprint. Landmark point, NOT a visitor entrance.
-- Do not use the official iframe's distinct view-center longitude 69.28241431542446.
INSERT INTO public.pois(id,city_id,name,name_local,category,location,hook,story,facts,sources,status,story_only,hero_photo_key)
VALUES('8a9db2e0-2001-4a01-8a01-000000000002','tashkent','Tashkent TV Tower',NULL,'landmark',
 extensions.ST_SetSRID(extensions.ST_MakePoint(69.284603,41.345569),4326)::extensions.geography,
 'A 375-metre tower with a slender shaft and three sweeping supports.',
 'Look for the three sweeping supports beneath Tashkent TV Tower. Uzbekistan’s official tourism portal describes a structure combining a central trunk, lattice frame and tripod. The tower stands 375 metres high. Construction began in 1978 and was completed in January 1985. Its distinctive silhouette brings broadcasting architecture into Tashkent’s skyline. The map marks the tower itself, not a confirmed public entrance; check current visitor arrangements directly before planning a visit.',
 '["The tower is 375 metres high.","Its structure combines a central trunk, lattice frame and tripod.","Construction began in 1978 and was completed in January 1985."]'::jsonb,
 '[{"title":"Uzbekistan Travel — Tashkent TV tower (history and structure)","url":"https://uzbekistan.travel/en/o/tashkent-tv-tower/"},{"title":"Official tourism page’s linked tower map feature (landmark point, not entrance)","url":"https://www.google.com/maps?cid=6046155356754967463"}]'::jsonb,
 'published',false,NULL)
ON CONFLICT(id) DO NOTHING;
