-- Initial Corridor Topology Seed for Amazon RDS PostgreSQL
INSERT INTO organizations (id, name, code, is_simulated)
VALUES ('org-nh-demo', 'National Highway Demo Operations', 'NH-DEMO', TRUE)
ON CONFLICT (id) DO NOTHING;

INSERT INTO highways (id, organization_id, code, name, is_simulated)
VALUES ('hw-nh-xx', 'org-nh-demo', 'NH-XX', 'NH-XX Fog-Prone Corridor (Demo Topology)', TRUE)
ON CONFLICT (id) DO NOTHING;

INSERT INTO zones (id, highway_id, name, corridor_range, description, centroid_lat, centroid_lng, polygon_json, is_simulated)
VALUES
  ('zone-a', 'hw-nh-xx', 'Zone A — North Approach', 'KM 10.0 – KM 22.0', 'Upstream entry stretch feeding into the low-lying fog basin.', 27.955, 77.575, '[[27.995,77.54],[27.995,77.61],[27.915,77.61],[27.915,77.54]]', TRUE),
  ('zone-b', 'hw-nh-xx', 'Zone B — Fog Basin Corridor', 'KM 22.0 – KM 34.0', 'Low-lying river-crossing stretch prone to sudden dense fog.', 27.865, 77.645, '[[27.915,77.6],[27.915,77.685],[27.815,77.685],[27.815,77.6]]', TRUE),
  ('zone-c', 'hw-nh-xx', 'Zone C — South Interchange', 'KM 34.0 – KM 46.0', 'Downstream exit and toll-plaza approach.', 27.775, 77.715, '[[27.815,77.675],[27.815,77.755],[27.735,77.755],[27.735,77.675]]', TRUE)
ON CONFLICT (id) DO NOTHING;

INSERT INTO road_segments (id, highway_id, zone_id, name, direction, upstream_segment_ids, downstream_segment_ids, coordinates_json, risk_level, is_simulated)
VALUES
  ('seg-a1', 'hw-nh-xx', 'zone-a', 'Segment A1 (KM 10–16 Southbound)', 'Southbound', '[]', '["seg-a2"]', '[[27.99,77.55],[27.96,77.572]]', 'normal', TRUE),
  ('seg-a2', 'hw-nh-xx', 'zone-a', 'Segment A2 (KM 16–22 Southbound)', 'Southbound', '["seg-a1"]', '["seg-b1"]', '[[27.96,77.572],[27.92,77.602]]', 'elevated', TRUE),
  ('seg-b1', 'hw-nh-xx', 'zone-b', 'Segment B1 (KM 22–28 Southbound)', 'Southbound', '["seg-a2"]', '["seg-b2"]', '[[27.92,77.602],[27.87,77.64]]', 'high', TRUE),
  ('seg-b2', 'hw-nh-xx', 'zone-b', 'Segment B2 (KM 28–34 Southbound)', 'Southbound', '["seg-b1"]', '["seg-c1"]', '[[27.87,77.64],[27.82,77.68]]', 'high', TRUE),
  ('seg-c1', 'hw-nh-xx', 'zone-c', 'Segment C1 (KM 34–40 Southbound)', 'Southbound', '["seg-b2"]', '["seg-c2"]', '[[27.82,77.68],[27.78,77.71]]', 'normal', TRUE),
  ('seg-c2', 'hw-nh-xx', 'zone-c', 'Segment C2 (KM 40–46 Southbound)', 'Southbound', '["seg-c1"]', '[]', '[[27.78,77.71],[27.74,77.74]]', 'normal', TRUE)
ON CONFLICT (id) DO NOTHING;

INSERT INTO cameras (id, highway_id, zone_id, segment_id, name, location_label, lat, lng, is_simulated)
VALUES
  ('cam-1', 'hw-nh-xx', 'zone-a', 'seg-a1', 'Camera 1 — KM 12 Gantry', 'KM 12.4 · Zone A', 27.978, 77.559, TRUE),
  ('cam-2', 'hw-nh-xx', 'zone-a', 'seg-a2', 'Camera 2 — KM 18 Overpass', 'KM 18.1 · Zone A', 27.946, 77.583, TRUE),
  ('cam-3', 'hw-nh-xx', 'zone-a', 'seg-a2', 'Camera 3 — KM 21 Basin Entry', 'KM 21.3 · Zone A', 27.926, 77.598, TRUE),
  ('cam-4', 'hw-nh-xx', 'zone-b', 'seg-b1', 'Camera 4 — KM 24 River Bridge', 'KM 24.0 · Zone B', 27.898, 77.619, TRUE),
  ('cam-5', 'hw-nh-xx', 'zone-b', 'seg-b2', 'Camera 5 — KM 30 Fog Pocket', 'KM 30.2 · Zone B', 27.848, 77.658, TRUE),
  ('cam-6', 'hw-nh-xx', 'zone-b', 'seg-b2', 'Camera 6 — KM 33 Basin Exit', 'KM 33.4 · Zone B', 27.826, 77.675, TRUE),
  ('cam-7', 'hw-nh-xx', 'zone-c', 'seg-c1', 'Camera 7 — KM 36 Interchange', 'KM 36.5 · Zone C', 27.801, 77.694, TRUE),
  ('cam-8', 'hw-nh-xx', 'zone-c', 'seg-c2', 'Camera 8 — KM 42 Toll Approach', 'KM 42.0 · Zone C', 27.764, 77.722, TRUE),
  ('cam-9', 'hw-nh-xx', 'zone-c', 'seg-c2', 'Camera 9 — KM 45 South Exit', 'KM 45.2 · Zone C', 27.746, 77.736, TRUE)
ON CONFLICT (id) DO NOTHING;
