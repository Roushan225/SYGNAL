-- SYGNAL / AHEAD — Amazon RDS PostgreSQL Schema
-- Run against a PostgreSQL 15+ instance via psql "$DATABASE_URL" -f backend/db/schema.sql

CREATE TABLE IF NOT EXISTS organizations (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  code TEXT NOT NULL,
  is_simulated BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS highways (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  is_simulated BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS zones (
  id TEXT PRIMARY KEY,
  highway_id TEXT NOT NULL REFERENCES highways(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  corridor_range TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  centroid_lat DOUBLE PRECISION NOT NULL,
  centroid_lng DOUBLE PRECISION NOT NULL,
  polygon_json JSONB NOT NULL,
  is_custom BOOLEAN NOT NULL DEFAULT FALSE,
  is_simulated BOOLEAN NOT NULL DEFAULT FALSE,
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS road_segments (
  id TEXT PRIMARY KEY,
  highway_id TEXT NOT NULL REFERENCES highways(id) ON DELETE CASCADE,
  zone_id TEXT NOT NULL REFERENCES zones(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  direction TEXT NOT NULL,
  upstream_segment_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  downstream_segment_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  coordinates_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  risk_level TEXT NOT NULL DEFAULT 'normal',
  is_simulated BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS cameras (
  id TEXT PRIMARY KEY,
  highway_id TEXT NOT NULL REFERENCES highways(id) ON DELETE CASCADE,
  zone_id TEXT NOT NULL REFERENCES zones(id) ON DELETE CASCADE,
  segment_id TEXT NOT NULL REFERENCES road_segments(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  location_label TEXT NOT NULL,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  source_type TEXT NOT NULL DEFAULT 'uploaded_dev_clip',
  connection_status TEXT NOT NULL DEFAULT 'online',
  calibrated_for_speed BOOLEAN NOT NULL DEFAULT FALSE,
  calibration_mpp DOUBLE PRECISION,
  last_updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  is_simulated BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS camera_uploads (
  id TEXT PRIMARY KEY,
  camera_id TEXT NOT NULL REFERENCES cameras(id) ON DELETE CASCADE,
  file_name TEXT NOT NULL,
  stored_file_name TEXT NOT NULL,
  storage_backend TEXT NOT NULL DEFAULT 's3', -- 's3' | 'local'
  s3_bucket TEXT,
  s3_key TEXT,
  container TEXT,
  mime_type TEXT NOT NULL,
  size_bytes BIGINT NOT NULL,
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS video_analysis_jobs (
  job_id TEXT PRIMARY KEY,
  camera_id TEXT NOT NULL REFERENCES cameras(id) ON DELETE CASCADE,
  upload_id TEXT REFERENCES camera_uploads(id) ON DELETE SET NULL,
  clip_file_name TEXT NOT NULL,
  recording_timestamp TIMESTAMPTZ,
  status TEXT NOT NULL, -- queued | processing | completed | completed_with_warnings | failed
  progress_pct INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  started_at TIMESTAMPTZ,
  finished_at TIMESTAMPTZ,
  processing_duration_ms INTEGER,
  error_message TEXT,
  technical_error TEXT,
  video_metadata_json JSONB,
  analysis_parameters_json JSONB,
  detections_json JSONB,
  speed_metrics_json JSONB,
  density_clustering_json JSONB,
  temporal_analysis_json JSONB,
  quality_warnings_json JSONB,
  evidence_frames_json JSONB,
  review_status TEXT DEFAULT 'pending_operator_review',
  operator_note TEXT,
  reviewed_by TEXT,
  reviewed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS weather_observations (
  id BIGSERIAL PRIMARY KEY,
  zone_id TEXT NOT NULL REFERENCES zones(id) ON DELETE CASCADE,
  centroid_lat DOUBLE PRECISION NOT NULL,
  centroid_lng DOUBLE PRECISION NOT NULL,
  status TEXT NOT NULL,
  source TEXT NOT NULL,
  observed_at TIMESTAMPTZ,
  fetched_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ttl_seconds INTEGER NOT NULL DEFAULT 300,
  temperature_c DOUBLE PRECISION,
  humidity_pct INTEGER,
  visibility_meters INTEGER,
  wind_speed_ms DOUBLE PRECISION,
  wind_direction_deg INTEGER,
  rainfall_mm_1h DOUBLE PRECISION,
  weather_condition TEXT,
  weather_description TEXT,
  fog_mist_reported BOOLEAN NOT NULL DEFAULT FALSE,
  forecast_summary TEXT,
  error_message TEXT
);

CREATE TABLE IF NOT EXISTS corridor_sessions (
  session_id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  highway_id TEXT NOT NULL REFERENCES highways(id) ON DELETE CASCADE,
  zone_id TEXT NOT NULL REFERENCES zones(id) ON DELETE CASCADE,
  direction TEXT NOT NULL,
  status TEXT NOT NULL,
  camera_slots_json JSONB NOT NULL,
  comparisons_json JSONB,
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  error_message TEXT
);

CREATE TABLE IF NOT EXISTS risk_assessments (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES corridor_sessions(session_id) ON DELETE CASCADE,
  model_used TEXT NOT NULL,
  risk_severity TEXT NOT NULL,
  confidence TEXT NOT NULL,
  affected_segment TEXT,
  urgency TEXT,
  executive_assessment TEXT NOT NULL,
  full_assessment_json JSONB NOT NULL,
  generated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS response_recommendations (
  id TEXT PRIMARY KEY,
  assessment_id TEXT NOT NULL REFERENCES risk_assessments(id) ON DELETE CASCADE,
  priority TEXT NOT NULL,
  action TEXT NOT NULL,
  target_authority TEXT NOT NULL,
  affected_location TEXT,
  reason TEXT,
  timeframe TEXT,
  supporting_evidence TEXT NOT NULL,
  decision TEXT NOT NULL DEFAULT 'pending',
  decided_by TEXT,
  decided_at TIMESTAMPTZ,
  operator_note TEXT
);

CREATE TABLE IF NOT EXISTS incidents (
  id TEXT PRIMARY KEY,
  highway_id TEXT NOT NULL REFERENCES highways(id) ON DELETE CASCADE,
  zone_id TEXT NOT NULL REFERENCES zones(id) ON DELETE CASCADE,
  segment_id TEXT REFERENCES road_segments(id) ON DELETE SET NULL,
  source_type TEXT NOT NULL, -- uploaded_video_analysis | operator_reported | demo_simulated
  severity TEXT NOT NULL,
  status TEXT NOT NULL,
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  lat DOUBLE PRECISION,
  lng DOUBLE PRECISION,
  reported_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS driver_warnings (
  id TEXT PRIMARY KEY,
  highway_code TEXT NOT NULL,
  segment_id TEXT REFERENCES road_segments(id) ON DELETE SET NULL,
  segment_name TEXT NOT NULL,
  severity TEXT NOT NULL,
  headline TEXT NOT NULL,
  recommended_action TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft', -- draft | approved | published | expired
  approved_by TEXT,
  last_updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  is_simulated BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS audit_events (
  id TEXT PRIMARY KEY,
  timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  zone_id TEXT NOT NULL,
  session_id TEXT,
  data_source TEXT NOT NULL,
  details TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_jobs_camera_created ON video_analysis_jobs(camera_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_weather_zone_fetched ON weather_observations(zone_id, fetched_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_timestamp ON audit_events(timestamp DESC);
