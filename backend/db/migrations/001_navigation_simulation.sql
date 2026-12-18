-- =============================================================================
-- SYGNAL / AHEAD — Additive Migration 001: Navigation, Simulation & Deliveries
-- Backward-compatible extension for existing Amazon RDS PostgreSQL (14 tables).
--
-- IMPORTANT:
--   • Do NOT run blindly against a populated production database without review.
--   • Test on a disposable PostgreSQL database or schema clone first.
--   • Preserves all 14 existing tables, primary keys, and foreign keys.
-- =============================================================================

BEGIN;

-- 1. Optional additive metadata columns on existing incidents & driver_warnings
ALTER TABLE incidents
  ADD COLUMN IF NOT EXISTS direction TEXT,
  ADD COLUMN IF NOT EXISTS confidence DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS evidence_ref TEXT,
  ADD COLUMN IF NOT EXISTS simulation_run_id TEXT,
  ADD COLUMN IF NOT EXISTS hazard_kind TEXT,
  ADD COLUMN IF NOT EXISTS observation_count INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE driver_warnings
  ADD COLUMN IF NOT EXISTS direction TEXT,
  ADD COLUMN IF NOT EXISTS confidence DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS evidence_ref TEXT,
  ADD COLUMN IF NOT EXISTS hazard_kind TEXT,
  ADD COLUMN IF NOT EXISTS route_relevance TEXT,
  ADD COLUMN IF NOT EXISTS simulation_run_id TEXT,
  ADD COLUMN IF NOT EXISTS source_type TEXT NOT NULL DEFAULT 'simulated',
  ADD COLUMN IF NOT EXISTS incident_id TEXT REFERENCES incidents(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ;

-- 2. Driver route sessions (stores only active/recent journey metadata; avoid indefinite raw GPS history)
CREATE TABLE IF NOT EXISTS driver_route_sessions (
  session_id TEXT PRIMARY KEY,
  subject_id TEXT,
  label TEXT NOT NULL DEFAULT 'Driver',
  mode TEXT NOT NULL CHECK (mode IN ('live', 'simulation')),
  simulation_run_id TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'ended')),
  origin_label TEXT NOT NULL DEFAULT 'Origin',
  origin_lat DOUBLE PRECISION NOT NULL,
  origin_lng DOUBLE PRECISION NOT NULL,
  destination_label TEXT NOT NULL DEFAULT 'Destination',
  destination_lat DOUBLE PRECISION NOT NULL,
  destination_lng DOUBLE PRECISION NOT NULL,
  route_provider TEXT NOT NULL DEFAULT 'corridor_graph',
  route_path_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  distance_meters INTEGER,
  duration_seconds INTEGER,
  current_lat DOUBLE PRECISION NOT NULL,
  current_lng DOUBLE PRECISION NOT NULL,
  current_heading_deg DOUBLE PRECISION NOT NULL DEFAULT 0,
  current_segment_id TEXT REFERENCES road_segments(id) ON DELETE SET NULL,
  current_direction TEXT,
  route_match_status TEXT NOT NULL DEFAULT 'pending',
  matched_segments_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ended_at TIMESTAMPTZ
);

-- 3. Coordinated simulation runs (one shared simulation_run_id across driver, admin & trace)
CREATE TABLE IF NOT EXISTS simulation_runs (
  simulation_run_id TEXT PRIMARY KEY,
  scenario_id TEXT NOT NULL,
  scenario_name TEXT NOT NULL,
  session_id TEXT REFERENCES driver_route_sessions(session_id) ON DELETE SET NULL,
  status TEXT NOT NULL, -- created | validating | ready | running | paused | stopped | completed | failed
  is_simulated BOOLEAN NOT NULL DEFAULT TRUE CHECK (is_simulated = TRUE),
  simulation_time_seconds DOUBLE PRECISION NOT NULL DEFAULT 0,
  duration_seconds DOUBLE PRECISION NOT NULL,
  processed_event_keys_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  last_processed_event_key TEXT,
  current_lat DOUBLE PRECISION,
  current_lng DOUBLE PRECISION,
  current_heading_deg DOUBLE PRECISION NOT NULL DEFAULT 0,
  current_segment_id TEXT,
  current_direction TEXT,
  error_message TEXT,
  validation_errors_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  idempotency_key TEXT UNIQUE,
  created_by TEXT NOT NULL DEFAULT 'operator',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  started_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ended_at TIMESTAMPTZ
);

-- 4. Persisted simulation / processing timeline events (backs "How AHEAD Works / Live System Trace")
CREATE TABLE IF NOT EXISTS simulation_events (
  id TEXT PRIMARY KEY,
  simulation_run_id TEXT REFERENCES simulation_runs(simulation_run_id) ON DELETE CASCADE,
  stage TEXT NOT NULL,
  status TEXT NOT NULL, -- pending | running | completed | skipped | failed | unknown
  title TEXT NOT NULL,
  explanation TEXT NOT NULL,
  source_type TEXT NOT NULL, -- simulated | uploaded_dev_clip | weather_api | authorized_live
  camera_id TEXT,
  segment_id TEXT,
  incident_id TEXT,
  warning_id TEXT,
  evidence_ref TEXT,
  reason TEXT,
  meta_json JSONB,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Notification delivery attempts & outcome tracking (persisted before delivery)
CREATE TABLE IF NOT EXISTS notification_deliveries (
  id TEXT PRIMARY KEY,
  warning_id TEXT REFERENCES driver_warnings(id) ON DELETE CASCADE,
  session_id TEXT REFERENCES driver_route_sessions(session_id) ON DELETE CASCADE,
  simulation_run_id TEXT,
  transport TEXT NOT NULL, -- sse | polling | websocket
  status TEXT NOT NULL, -- created | queued | sent | acknowledged | failed | expired
  attempt_count INTEGER NOT NULL DEFAULT 1,
  idempotency_key TEXT NOT NULL UNIQUE,
  last_error TEXT,
  attempted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  acknowledged_at TIMESTAMPTZ
);

-- Targeted indexes for actual query patterns
CREATE INDEX IF NOT EXISTS idx_route_sessions_status ON driver_route_sessions(status, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_route_sessions_run ON driver_route_sessions(simulation_run_id);
CREATE INDEX IF NOT EXISTS idx_sim_runs_status ON simulation_runs(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sim_events_run_time ON simulation_events(simulation_run_id, occurred_at ASC);
CREATE INDEX IF NOT EXISTS idx_deliveries_session ON notification_deliveries(session_id, attempted_at DESC);
CREATE INDEX IF NOT EXISTS idx_warnings_run ON driver_warnings(simulation_run_id, last_updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_incidents_run ON incidents(simulation_run_id, reported_at DESC);

COMMIT;

-- =============================================================================
-- ROLLBACK INSTRUCTIONS (manual, review before running on non-empty DBs)
-- =============================================================================
-- BEGIN;
-- DROP TABLE IF EXISTS notification_deliveries;
-- DROP TABLE IF EXISTS simulation_events;
-- DROP TABLE IF EXISTS simulation_runs;
-- DROP TABLE IF EXISTS driver_route_sessions;
-- ALTER TABLE driver_warnings
--   DROP COLUMN IF EXISTS expires_at,
--   DROP COLUMN IF EXISTS incident_id,
--   DROP COLUMN IF EXISTS source_type,
--   DROP COLUMN IF EXISTS simulation_run_id,
--   DROP COLUMN IF EXISTS route_relevance,
--   DROP COLUMN IF EXISTS hazard_kind,
--   DROP COLUMN IF EXISTS evidence_ref,
--   DROP COLUMN IF EXISTS confidence,
--   DROP COLUMN IF EXISTS direction;
-- ALTER TABLE incidents
--   DROP COLUMN IF EXISTS updated_at,
--   DROP COLUMN IF EXISTS observation_count,
--   DROP COLUMN IF EXISTS hazard_kind,
--   DROP COLUMN IF EXISTS simulation_run_id,
--   DROP COLUMN IF EXISTS evidence_ref,
--   DROP COLUMN IF EXISTS confidence,
--   DROP COLUMN IF EXISTS direction;
-- COMMIT;
