-- Stockholm launch catalog: six original, source-backed place stories.
-- Coordinates: Data © OpenStreetMap contributors, ODbL 1.0.
-- https://www.openstreetmap.org/copyright

INSERT INTO public.cities (id, name, center, default_zoom, status)
VALUES (
  'stockholm',
  'Stockholm',
  extensions.ST_SetSRID(extensions.ST_MakePoint(18.0686, 59.3293), 4326)::extensions.geography,
  13,
  'active'
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.pois (
  id, city_id, name, name_local, category, location, hook, story,
  facts, sources, status, story_only
)
VALUES
  (
    '7a9db2e0-1001-4a01-8a01-000000000001',
    'stockholm',
    'Stockholm City Hall',
    'Stockholms stadshus',
    'landmark',
    extensions.ST_SetSRID(extensions.ST_MakePoint(18.0542148, 59.3274942), 4326)::extensions.geography,
    'A waterfront landmark where Stockholm’s civic life and architecture meet.',
    'Stockholm City Hall stands on the eastern tip of Kungsholmen, facing Riddarfjärden. Guided tours lead through its ceremonial rooms and explain how the building has grown into a setting for civic life, culture and celebration. Outside, the park follows the waterfront with sculptures and close views of the distinctive brick architecture. The City Hall tower adds a viewpoint over the surrounding islands. It is a place to see both the everyday work of the city and the skyline that Stockholm has made its own.',
    '["The official visitor programme includes guided tours of the building.", "The tower offers views across central Stockholm.", "City Hall Park lies along the waterfront beside the building."]'::jsonb,
    '[
      {"title":"Stockholm City Hall — official visitor information","url":"https://stadshuset.stockholm/en/"},
      {"title":"Coordinates © OpenStreetMap contributors, ODbL 1.0","url":"https://www.openstreetmap.org/relation/29368"}
    ]'::jsonb,
    'published',
    false
  ),
  (
    '7a9db2e0-1001-4a01-8a01-000000000002',
    'stockholm',
    'Vasa Museum',
    'Vasamuseet',
    'museum',
    extensions.ST_SetSRID(extensions.ST_MakePoint(18.0913682, 59.3281453), 4326)::extensions.geography,
    'A seventeenth-century warship whose first voyage ended in Stockholm’s harbour.',
    'The warship Vasa sank on its maiden voyage in Stockholm in 1628. After 333 years on the seabed, the ship was salvaged in 1961. It was first exhibited to the public in 1962. The museum presents the vessel at the centre of a story about ambition, craftsmanship and maritime life. Walking around the preserved hull reveals its scale, carvings and the many details of life connected to the ship. Few places make the distance between a grand plan and an abrupt ending feel so immediate.',
    '["Vasa sank on its maiden voyage in 1628.", "The ship spent 333 years on the seabed before salvage.", "Vasa was first exhibited to the public in 1962."]'::jsonb,
    '[
      {"title":"Vasa Museum — Vasa’s timeline","url":"https://www.vasamuseet.se/en/explore/history-of-the-ship-vasa/vasas-timeline"},
      {"title":"Coordinates © OpenStreetMap contributors, ODbL 1.0","url":"https://www.openstreetmap.org/way/27288534"}
    ]'::jsonb,
    'published',
    false
  ),
  (
    '7a9db2e0-1001-4a01-8a01-000000000003',
    'stockholm',
    'The Royal Palace',
    'Kungliga slottet',
    'landmark',
    extensions.ST_SetSRID(extensions.ST_MakePoint(18.0701645, 59.3269277), 4326)::extensions.geography,
    'A working royal residence and baroque landmark beside Gamla stan.',
    'The Royal Palace of Stockholm is the King’s official residence and a setting for many of the monarchy’s official receptions. Designed in baroque style by architect Nicodemus Tessin, it contains more than 600 rooms across eleven floors. Visitors can encounter the Royal Apartments, the Treasury, the Tre Kronor Museum and the Royal Chapel, alongside the changing of the guard. The palace brings together a royal home, a workplace and a cultural monument in one vast building at the edge of Gamla stan.',
    '["The palace is the King’s official residence and a working royal workplace.", "Its baroque design is by architect Nicodemus Tessin.", "The palace has more than 600 rooms across eleven floors."]'::jsonb,
    '[
      {"title":"The Royal Palace — Swedish Royal Palaces","url":"https://www.kungligaslotten.se/english/royal-palaces-and-sites/the-royal-palace.html"},
      {"title":"Coordinates © OpenStreetMap contributors, ODbL 1.0","url":"https://www.openstreetmap.org/relation/34394"}
    ]'::jsonb,
    'published',
    false
  ),
  (
    '7a9db2e0-1001-4a01-8a01-000000000004',
    'stockholm',
    'Fotografiska',
    NULL,
    'museum',
    extensions.ST_SetSRID(extensions.ST_MakePoint(18.0847007, 59.3180039), 4326)::extensions.geography,
    'Photography, art and culture beside the water at Slussen.',
    'Fotografiska Stockholm sits at Stadsgårdshamnen 22, where the city meets the water near Slussen. The museum brings photography, art and culture together through changing exhibitions, events and guided experiences. Restaurants and bars make it easy to stay after the galleries, while the waterfront setting adds a distinctly Stockholm perspective to the visit. Fotografiska was founded in Stockholm in 2010 and has become a place where contemporary images open onto conversations about the wider world.',
    '["Fotografiska Stockholm is at Stadsgårdshamnen 22.", "The museum was founded in Stockholm in 2010.", "Its programme spans photography, art, culture and events."]'::jsonb,
    '[
      {"title":"Fotografiska Stockholm — official website","url":"https://stockholm.fotografiska.com/sv"},
      {"title":"About Fotografiska","url":"https://www.fotografiska.com/about"},
      {"title":"Coordinates © OpenStreetMap contributors, ODbL 1.0","url":"https://www.openstreetmap.org/node/868261113"}
    ]'::jsonb,
    'published',
    false
  ),
  (
    '7a9db2e0-1001-4a01-8a01-000000000005',
    'stockholm',
    'Monteliusvägen',
    NULL,
    'street',
    extensions.ST_SetSRID(extensions.ST_MakePoint(18.0604556, 59.3207312), 4326)::extensions.geography,
    'A ridge-top walk with a broad view across Lake Mälaren.',
    'Monteliusvägen follows the ridge of Södermalm, with a 500-metre walking path and an open view north across Lake Mälaren toward Riddarholmen and Stockholm City Hall. Houses line one side while the water and city unfold on the other. The path is especially popular around sunrise and sunset, when the changing light picks out the islands and rooftops. It is a short walk with a strong sense of Stockholm’s geography: a place to pause and see how the districts fit together.',
    '["The path follows a ridge on Södermalm.", "The walking route is approximately 500 metres long.", "The view looks north over Lake Mälaren toward Riddarholmen and City Hall."]'::jsonb,
    '[
      {"title":"Monteliusvägen — Visit Stockholm","url":"https://www.visitstockholm.com/o/monteliusvagen/"},
      {"title":"Coordinates © OpenStreetMap contributors, ODbL 1.0","url":"https://www.openstreetmap.org/way/144024295"}
    ]'::jsonb,
    'published',
    false
  ),
  (
    '7a9db2e0-1001-4a01-8a01-000000000006',
    'stockholm',
    'Skansen',
    NULL,
    'museum',
    extensions.ST_SetSRID(extensions.ST_MakePoint(18.1052823, 59.3266228), 4326)::extensions.geography,
    'Historic houses, living traditions and Nordic animals on Djurgården.',
    'Skansen, founded in 1891 by Artur Hazelius, is the world’s oldest open-air museum. Houses and other buildings from across Sweden were brought to the site to show how people lived and worked in different parts of the country. The museum continues to combine historic settings with craft demonstrations, gardens, music and seasonal traditions. Nordic animals add another dimension to this portrait of Sweden. Walking through Skansen means moving between places and periods while remaining in the green heart of Djurgården.',
    '["Skansen was founded by Artur Hazelius in 1891.", "It is the world’s oldest open-air museum.", "Historic buildings from across Sweden were relocated to the museum."]'::jsonb,
    '[
      {"title":"Our history — Skansen","url":"https://www.skansen.se/en/about-skansen/our-history/"},
      {"title":"Coordinates © OpenStreetMap contributors, ODbL 1.0","url":"https://www.openstreetmap.org/way/377977591"}
    ]'::jsonb,
    'published',
    false
  )
ON CONFLICT (id) DO NOTHING;
