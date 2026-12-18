import {
  DEMO_CAMERAS,
  DEMO_DRIVER_WARNINGS,
  DEMO_SEGMENTS,
  DEMO_ZONES,
} from "@/data/ahead-seed";
import { readAuditEvents, appendAuditEvent } from "@/lib/ahead/audit";
import {
  listCorridorSessions,
  readCorridorSession,
  writeCorridorSession,
} from "@/lib/ahead/corridor";
import { isDatabaseConfigured, queryDb } from "@/lib/ahead/db";
import type {
  AuditEventRecord,
  Camera,
  CorridorSession,
  DataSourceLabel,
  DriverWarningSummary,
  RoadSegment,
  VideoAnalysisJob,
  Zone,
} from "@/lib/ahead/types";
import {
  getLatestJobForCamera,
  readJob,
  writeJob,
} from "@/lib/ahead/video-storage";

/**
 * Unified repository layer:
 * - Uses Amazon RDS PostgreSQL when DATABASE_URL is configured (throws meaningful errors if RDS is unreachable).
 * - Uses local persisted JSON + clearly labelled demo topology only when DATABASE_URL is not yet configured.
 */

export async function getAllZones(): Promise<Zone[]> {
  if (!isDatabaseConfigured()) {
    return DEMO_ZONES;
  }
  const res = await queryDb<{
    id: string;
    highway_id: string;
    name: string;
    corridor_range: string;
    description: string;
    centroid_lat: number;
    centroid_lng: number;
    polygon_json: [number, number][];
    is_simulated: boolean;
  }>("SELECT id, highway_id, name, corridor_range, description, centroid_lat, centroid_lng, polygon_json, is_simulated FROM zones ORDER BY id");

  return res.rows.map((r) => ({
    id: r.id,
    highwayId: r.highway_id,
    name: r.name,
    corridorRange: r.corridor_range,
    description: r.description,
    center: [r.centroid_lat, r.centroid_lng],
    polygon: r.polygon_json,
    isSimulated: r.is_simulated,
  }));
}

export async function getSegmentsForZone(zoneId: string): Promise<RoadSegment[]> {
  if (!isDatabaseConfigured()) {
    return DEMO_SEGMENTS.filter((s) => s.zoneId === zoneId);
  }
  const res = await queryDb<{
    id: string;
    highway_id: string;
    zone_id: string;
    name: string;
    direction: string;
    upstream_segment_ids: string[];
    downstream_segment_ids: string[];
    coordinates_json: [number, number][];
    risk_level: RoadSegment["riskLevel"];
    is_simulated: boolean;
  }>(
    "SELECT id, highway_id, zone_id, name, direction, upstream_segment_ids, downstream_segment_ids, coordinates_json, risk_level, is_simulated FROM road_segments WHERE zone_id = $1 ORDER BY id",
    [zoneId]
  );

  return res.rows.map((r) => ({
    id: r.id,
    highwayId: r.highway_id,
    zoneId: r.zone_id,
    name: r.name,
    direction: r.direction,
    upstreamSegmentIds: r.upstream_segment_ids,
    downstreamSegmentIds: r.downstream_segment_ids,
    coordinates: r.coordinates_json,
    riskLevel: r.risk_level,
    isSimulated: r.is_simulated,
  }));
}

export async function getCamerasForZone(zoneId: string): Promise<Camera[]> {
  if (!isDatabaseConfigured()) {
    return DEMO_CAMERAS.filter((c) => c.zoneId === zoneId);
  }
  const res = await queryDb<{
    id: string;
    highway_id: string;
    zone_id: string;
    segment_id: string;
    name: string;
    location_label: string;
    lat: number;
    lng: number;
    source_type: Camera["sourceType"];
    connection_status: Camera["connectionStatus"];
    calibrated_for_speed: boolean;
    last_updated_at: Date;
    is_simulated: boolean;
  }>(
    "SELECT id, highway_id, zone_id, segment_id, name, location_label, lat, lng, source_type, connection_status, calibrated_for_speed, last_updated_at, is_simulated FROM cameras WHERE zone_id = $1 ORDER BY id",
    [zoneId]
  );

  return res.rows.map((r) => ({
    id: r.id,
    highwayId: r.highway_id,
    zoneId: r.zone_id,
    segmentId: r.segment_id,
    name: r.name,
    locationLabel: r.location_label,
    lat: r.lat,
    lng: r.lng,
    sourceType: r.source_type,
    connectionStatus: r.connection_status,
    calibratedForSpeed: r.calibrated_for_speed,
    lastUpdatedAt: new Date(r.last_updated_at).toISOString(),
    reliabilityNote: "Synced from Amazon RDS PostgreSQL.",
    observationSummary: {
      vehicleDensity: "unknown",
      relativeMovement: "unknown",
      fogIndicator: "unknown",
      imageQuality: "good",
      observedAt: new Date(r.last_updated_at).toISOString(),
    },
    isSimulated: r.is_simulated,
  }));
}

export async function persistJobToStore(job: VideoAnalysisJob): Promise<void> {
  await writeJob(job);
  if (!isDatabaseConfigured()) return;

  await queryDb(
    `INSERT INTO video_analysis_jobs (
      job_id, camera_id, clip_file_name, recording_timestamp, status, progress_pct,
      created_at, started_at, finished_at, processing_duration_ms, error_message, technical_error,
      video_metadata_json, analysis_parameters_json, detections_json, speed_metrics_json,
      density_clustering_json, temporal_analysis_json, quality_warnings_json, evidence_frames_json,
      review_status, operator_note, reviewed_by, reviewed_at
    ) VALUES (
      $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24
    )
    ON CONFLICT (job_id) DO UPDATE SET
      status = EXCLUDED.status,
      progress_pct = EXCLUDED.progress_pct,
      finished_at = EXCLUDED.finished_at,
      processing_duration_ms = EXCLUDED.processing_duration_ms,
      error_message = EXCLUDED.error_message,
      technical_error = EXCLUDED.technical_error,
      video_metadata_json = EXCLUDED.video_metadata_json,
      analysis_parameters_json = EXCLUDED.analysis_parameters_json,
      detections_json = EXCLUDED.detections_json,
      speed_metrics_json = EXCLUDED.speed_metrics_json,
      density_clustering_json = EXCLUDED.density_clustering_json,
      temporal_analysis_json = EXCLUDED.temporal_analysis_json,
      quality_warnings_json = EXCLUDED.quality_warnings_json,
      evidence_frames_json = EXCLUDED.evidence_frames_json,
      review_status = EXCLUDED.review_status,
      operator_note = EXCLUDED.operator_note,
      reviewed_by = EXCLUDED.reviewed_by,
      reviewed_at = EXCLUDED.reviewed_at`,
    [
      job.jobId,
      job.cameraId,
      job.clipFileName,
      job.recordingTimestamp ?? null,
      job.status,
      job.progressPct,
      job.createdAt,
      job.startedAt ?? null,
      job.finishedAt ?? null,
      job.processingDurationMs ?? null,
      job.error ?? null,
      job.technicalError ?? null,
      job.videoMetadata ? JSON.stringify(job.videoMetadata) : null,
      job.analysisParameters ? JSON.stringify(job.analysisParameters) : null,
      job.results ? JSON.stringify(job.results.detectionsByClass) : null,
      job.results?.speedMetrics ? JSON.stringify(job.results.speedMetrics) : null,
      job.results?.densityAndClustering
        ? JSON.stringify(job.results.densityAndClustering)
        : null,
      job.results?.temporalAnalysis
        ? JSON.stringify(job.results.temporalAnalysis)
        : null,
      job.results ? JSON.stringify(job.results.qualityWarnings) : null,
      job.results ? JSON.stringify(job.results.evidenceFrames) : null,
      job.reviewStatus ?? "pending_operator_review",
      job.operatorNote ?? null,
      job.reviewedBy ?? null,
      job.reviewedAt ?? null,
    ]
  );
}

export async function getJobFromStore(jobId: string): Promise<VideoAnalysisJob | null> {
  return readJob(jobId);
}

export async function getLatestCameraJobFromStore(
  cameraId: string
): Promise<VideoAnalysisJob | null> {
  return getLatestJobForCamera(cameraId);
}

export async function persistCorridorToStore(session: CorridorSession): Promise<void> {
  await writeCorridorSession(session);
  if (!isDatabaseConfigured()) return;

  await queryDb(
    `INSERT INTO corridor_sessions (
      session_id, title, highway_id, zone_id, direction, status,
      camera_slots_json, comparisons_json, created_by, created_at, error_message
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
    ON CONFLICT (session_id) DO UPDATE SET
      status = EXCLUDED.status,
      camera_slots_json = EXCLUDED.camera_slots_json,
      comparisons_json = EXCLUDED.comparisons_json,
      error_message = EXCLUDED.error_message`,
    [
      session.sessionId,
      session.title,
      session.highwayId,
      session.zoneId,
      session.direction,
      session.status,
      JSON.stringify(session.cameras),
      session.upstreamToDownstreamSummary
        ? JSON.stringify(session.upstreamToDownstreamSummary)
        : null,
      session.createdBy,
      session.createdAt,
      session.error ?? null,
    ]
  );

  if (session.groqAssessment) {
    const a = session.groqAssessment;
    const assessId = `assess-${session.sessionId}`;
    await queryDb(
      `INSERT INTO risk_assessments (
        id, session_id, model_used, risk_severity, confidence, affected_segment,
        urgency, executive_assessment, full_assessment_json, generated_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
      ON CONFLICT (id) DO UPDATE SET
        full_assessment_json = EXCLUDED.full_assessment_json,
        risk_severity = EXCLUDED.risk_severity,
        confidence = EXCLUDED.confidence,
        generated_at = EXCLUDED.generated_at`,
      [
        assessId,
        session.sessionId,
        a.modelUsed,
        a.riskSeverity,
        a.confidence,
        a.affectedSegment ?? null,
        a.urgency ?? null,
        a.executiveAssessment,
        JSON.stringify(a),
        a.generatedAt,
      ]
    );
  }
}

export async function getCorridorFromStore(
  sessionId: string
): Promise<CorridorSession | null> {
  return readCorridorSession(sessionId);
}

export async function listCorridorsFromStore(): Promise<CorridorSession[]> {
  return listCorridorSessions();
}

export async function recordAuditToStore(params: {
  actor: string;
  action: string;
  zoneId: string;
  sessionId?: string;
  details: string;
  dataSource: DataSourceLabel;
}): Promise<AuditEventRecord> {
  const ev = await appendAuditEvent(params);
  if (isDatabaseConfigured()) {
    await queryDb(
      `INSERT INTO audit_events (id, timestamp, actor, action, zone_id, session_id, data_source, details)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       ON CONFLICT (id) DO NOTHING`,
      [
        ev.id,
        ev.timestamp,
        ev.actor,
        ev.action,
        ev.zoneId,
        ev.sessionId ?? null,
        ev.dataSource,
        ev.details,
      ]
    );
  }
  return ev;
}

export async function listAuditFromStore(): Promise<AuditEventRecord[]> {
  return readAuditEvents();
}

export async function getPublishedDriverWarnings(): Promise<DriverWarningSummary[]> {
  if (!isDatabaseConfigured()) {
    return DEMO_DRIVER_WARNINGS.filter((w) => w.status === "published");
  }
  const res = await queryDb<{
    id: string;
    highway_code: string;
    segment_id: string | null;
    segment_name: string;
    severity: "advisory" | "warning";
    headline: string;
    recommended_action: string;
    status: "published" | "expired";
    last_updated_at: Date;
    is_simulated: boolean;
  }>(
    "SELECT id, highway_code, segment_id, segment_name, severity, headline, recommended_action, status, last_updated_at, is_simulated FROM driver_warnings WHERE status = 'published' ORDER BY last_updated_at DESC"
  );

  return res.rows.map((r) => ({
    id: r.id,
    highwayCode: r.highway_code,
    segmentId: r.segment_id ?? "",
    segmentName: r.segment_name,
    severity: r.severity,
    headline: r.headline,
    recommendedAction: r.recommended_action,
    status: r.status,
    lastUpdatedAt: new Date(r.last_updated_at).toISOString(),
    isSimulated: r.is_simulated,
  }));
}
