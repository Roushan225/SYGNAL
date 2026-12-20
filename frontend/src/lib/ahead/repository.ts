import crypto from "node:crypto";
import { isDatabaseConfigured, queryDb } from "@/lib/ahead/db";
import {
  DEMO_CAMERAS,
  DEMO_HIGHWAY,
  DEMO_ORGANIZATION,
  DEMO_SEGMENTS,
  DEMO_ZONES,
} from "@/data/ahead-seed";
import { listHazards, listTraceForRun, listWarnings } from "@/lib/ahead/operations-store";
import { withOppositeCarriagewaySegments, withOppositeDemoCameras } from "@/lib/ahead/topology";

const TOPOLOGY_TTL_MS = 300_000; // 5 min for topology; writes invalidate immediately
declare global {
  var __aheadTopologyCache:
    | {
      orgHw?: { value: { organization: Organization; highway: Highway }; expiresAt: number };
      zones?: { value: Zone[]; expiresAt: number };
      segments?: { value: RoadSegment[]; expiresAt: number };
      cameras?: { value: Camera[]; expiresAt: number };
      incidents?: { value: OperationalAlert[]; expiresAt: number };
      corridors?: { value: CorridorSession[]; expiresAt: number };
      audit?: { value: AuditEventRecord[]; expiresAt: number };
    }
    | undefined;
}

function getTopoCache() {
  if (!globalThis.__aheadTopologyCache) {
    globalThis.__aheadTopologyCache = {};
  }
  return globalThis.__aheadTopologyCache;
}
import type {
  AuditEventRecord,
  Camera,
  CorridorCameraInput,
  CorridorSession,
  CustomZoneRecord,
  DataSourceLabel,
  DevClipMetadata,
  DriverWarningSummary,
  GroqCorridorAssessment,
  Highway,
  OperationalAlert,
  Organization,
  RecommendationDecision,
  RoadSegment,
  VideoAnalysisJob,
  WeatherObservation,
  Zone,
} from "@/lib/ahead/types";

export async function getOrganizationAndHighway(): Promise<{
  organization: Organization;
  highway: Highway;
}> {
  if (!isDatabaseConfigured()) {
    return { organization: DEMO_ORGANIZATION, highway: DEMO_HIGHWAY };
  }
  const cache = getTopoCache();
  if (cache.orgHw && cache.orgHw.expiresAt > Date.now()) {
    return cache.orgHw.value;
  }
  const [orgRes, hwRes] = await Promise.all([
    queryDb<{
      id: string;
      name: string;
      code: string;
      is_simulated: boolean;
    }>("SELECT id, name, code, is_simulated FROM organizations ORDER BY id LIMIT 1"),
    queryDb<{
      id: string;
      organization_id: string;
      code: string;
      name: string;
      is_simulated: boolean;
    }>("SELECT id, organization_id, code, name, is_simulated FROM highways ORDER BY id LIMIT 1"),
  ]);

  if (orgRes.rows.length === 0 || hwRes.rows.length === 0) {
    throw new Error("RDS database is missing organization or highway seed records.");
  }

  const o = orgRes.rows[0];
  const h = hwRes.rows[0];
  const value = {
    organization: {
      id: o.id,
      name: o.name,
      code: o.code,
      isSimulated: o.is_simulated,
    },
    highway: {
      id: h.id,
      organizationId: h.organization_id,
      code: h.code,
      name: h.name,
      isSimulated: h.is_simulated,
    },
  };
  cache.orgHw = { value, expiresAt: Date.now() + TOPOLOGY_TTL_MS };
  return value;
}

export async function getAllZones(): Promise<Zone[]> {
  if (!isDatabaseConfigured()) {
    return DEMO_ZONES;
  }
  const cache = getTopoCache();
  if (cache.zones && cache.zones.expiresAt > Date.now()) {
    return cache.zones.value;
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
  }>(
    "SELECT id, highway_id, name, corridor_range, description, centroid_lat, centroid_lng, polygon_json, is_simulated FROM zones ORDER BY id"
  );

  const value = res.rows.map((r) => ({
    id: r.id,
    highwayId: r.highway_id,
    name: r.name,
    corridorRange: r.corridor_range,
    description: r.description,
    center: [r.centroid_lat, r.centroid_lng] as [number, number],
    polygon: r.polygon_json,
    isSimulated: r.is_simulated,
  }));
  cache.zones = { value, expiresAt: Date.now() + TOPOLOGY_TTL_MS };
  return value;
}

export async function getZoneById(zoneId: string): Promise<Zone | null> {
  if (!isDatabaseConfigured()) {
    return DEMO_ZONES.find((z) => z.id === zoneId) ?? null;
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
  }>(
    "SELECT id, highway_id, name, corridor_range, description, centroid_lat, centroid_lng, polygon_json, is_simulated FROM zones WHERE id = $1 LIMIT 1",
    [zoneId]
  );
  if (res.rows.length === 0) return null;
  const r = res.rows[0];
  return {
    id: r.id,
    highwayId: r.highway_id,
    name: r.name,
    corridorRange: r.corridor_range,
    description: r.description,
    center: [r.centroid_lat, r.centroid_lng],
    polygon: r.polygon_json,
    isSimulated: r.is_simulated,
  };
}

export async function getCustomZonesFromDb(): Promise<CustomZoneRecord[]> {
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
    created_by: string | null;
    created_at: Date;
  }>(
    "SELECT id, highway_id, name, corridor_range, description, centroid_lat, centroid_lng, polygon_json, is_simulated, created_by, created_at FROM zones WHERE is_custom = TRUE ORDER BY created_at DESC"
  );

  return res.rows.map((r) => ({
    id: r.id,
    highwayId: r.highway_id,
    name: r.name,
    corridorRange: r.corridor_range,
    description: r.description,
    center: [r.centroid_lat, r.centroid_lng],
    polygon: r.polygon_json,
    associatedCameraIds: [],
    isSimulated: r.is_simulated,
    createdBy: r.created_by ?? "Admin",
    createdAt: new Date(r.created_at).toISOString(),
  }));
}

export async function saveCustomZoneToDb(zone: CustomZoneRecord): Promise<void> {
  await queryDb(
    `INSERT INTO zones (
      id, highway_id, name, corridor_range, description, centroid_lat, centroid_lng,
      polygon_json, is_custom, is_simulated, created_by, created_at
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,TRUE,$9,$10,$11)`,
    [
      zone.id,
      zone.highwayId,
      zone.name,
      zone.corridorRange,
      zone.description,
      zone.center[0],
      zone.center[1],
      JSON.stringify(zone.polygon),
      zone.isSimulated,
      zone.createdBy,
      zone.createdAt,
    ]
  );
  getTopoCache().zones = undefined;
}

export async function getAllSegments(): Promise<RoadSegment[]> {
  if (!isDatabaseConfigured()) {
    return withOppositeCarriagewaySegments(DEMO_SEGMENTS);
  }
  const cache = getTopoCache();
  if (cache.segments && cache.segments.expiresAt > Date.now()) {
    return cache.segments.value;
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
    "SELECT id, highway_id, zone_id, name, direction, upstream_segment_ids, downstream_segment_ids, coordinates_json, risk_level, is_simulated FROM road_segments ORDER BY id"
  );

  const value = res.rows.map((r) => ({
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
  cache.segments = { value, expiresAt: Date.now() + TOPOLOGY_TTL_MS };
  return value;
}

export async function getAllCameras(): Promise<Camera[]> {
  if (!isDatabaseConfigured()) {
    return withOppositeDemoCameras(DEMO_CAMERAS);
  }
  const cache = getTopoCache();
  if (cache.cameras && cache.cameras.expiresAt > Date.now()) {
    return cache.cameras.value;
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
    "SELECT id, highway_id, zone_id, segment_id, name, location_label, lat, lng, source_type, connection_status, calibrated_for_speed, last_updated_at, is_simulated FROM cameras ORDER BY id"
  );

  const value = res.rows.map((r) => ({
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
    reliabilityNote: "Loaded from Amazon RDS PostgreSQL.",
    observationSummary: {
      vehicleDensity: "unknown" as const,
      relativeMovement: "unknown" as const,
      fogIndicator: "unknown" as const,
      imageQuality: "good" as const,
      observedAt: new Date(r.last_updated_at).toISOString(),
    },
    isSimulated: r.is_simulated,
  }));
  cache.cameras = { value, expiresAt: Date.now() + TOPOLOGY_TTL_MS };
  return value;
}

export async function getCameraById(cameraId: string): Promise<Camera | null> {
  if (!isDatabaseConfigured()) {
    return withOppositeDemoCameras(DEMO_CAMERAS).find((c) => c.id === cameraId) ?? null;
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
    "SELECT id, highway_id, zone_id, segment_id, name, location_label, lat, lng, source_type, connection_status, calibrated_for_speed, last_updated_at, is_simulated FROM cameras WHERE id = $1 LIMIT 1",
    [cameraId]
  );
  if (res.rows.length === 0) return null;
  const r = res.rows[0];
  return {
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
    reliabilityNote: "Loaded from Amazon RDS PostgreSQL.",
    observationSummary: {
      vehicleDensity: "unknown",
      relativeMovement: "unknown",
      fogIndicator: "unknown",
      imageQuality: "good",
      observedAt: new Date(r.last_updated_at).toISOString(),
    },
    isSimulated: r.is_simulated,
  };
}

/** The officer's step on a detector accident. */
export async function setAccidentStatus(id: string, status: "patrol_sent" | "cleared"): Promise<boolean> {
  if (!id.startsWith("acc-")) return false;
  if (!isDatabaseConfigured()) {
    const hazard = listHazards().find((h) => h.hazardId === id);
    if (hazard) hazard.operatorNote = status;
    return Boolean(hazard);
  }
  const res = await queryDb("UPDATE incidents SET status = $2 WHERE id = $1", [id, status]);
  forgetCachedIncidents();
  return res.rowCount === 1;
}

/** Call after filing an incident, so the queue shows it at once. */
export function forgetCachedIncidents() {
  getTopoCache().incidents = undefined;
}

export async function getIncidentsFromDb(): Promise<OperationalAlert[]> {
  if (!isDatabaseConfigured()) {
    return listHazards().map((h) => ({
      id: h.hazardId,
      highwayId: DEMO_HIGHWAY.id,
      zoneId: h.zoneId,
      segmentId: h.segmentId,
      cameraIds: h.cameraIds,
      title: h.title,
      severity: h.severity === "high" ? "high" : h.severity === "warning" ? "medium" : "low",
      status:
        h.operatorNote === "patrol_sent" || h.operatorNote === "cleared"
          ? h.operatorNote
          : h.status === "pending_operator_review"
          ? "pending_verification"
          : h.status === "approved" || h.status === "published"
          ? "confirmed"
          : "new",
      lat: h.lat,
      lng: h.lng,
      summary: h.summary,
      reportedAt: h.lastObservedAt,
      isSimulated: h.isSimulated,
    }));
  }
  const cache = getTopoCache();
  if (cache.incidents && cache.incidents.expiresAt > Date.now()) {
    return cache.incidents.value;
  }
  const res = await queryDb<{
    id: string;
    highway_id: string;
    zone_id: string;
    segment_id: string | null;
    source_type: string;
    severity: "high" | "medium" | "low";
    status: OperationalAlert["status"];
    title: string;
    summary: string;
    lat: number | null;
    lng: number | null;
    reported_at: Date;
  }>(
    "SELECT id, highway_id, zone_id, segment_id, source_type, severity, status, title, summary, lat, lng, reported_at FROM incidents ORDER BY reported_at DESC"
  );

  const value = res.rows.map((r) => ({
    id: r.id,
    highwayId: r.highway_id,
    zoneId: r.zone_id,
    segmentId: r.segment_id ?? "",
    cameraIds: [],
    title: r.title,
    severity: r.severity,
    status: r.status,
    lat: r.lat ?? 27.865,
    lng: r.lng ?? 77.645,
    summary: r.summary,
    reportedAt: new Date(r.reported_at).toISOString(),
    isSimulated: r.source_type === "demo_simulated",
  }));
  cache.incidents = { value, expiresAt: Date.now() + TOPOLOGY_TTL_MS };
  return value;
}

export async function getLatestClipFromDb(
  cameraId: string
): Promise<DevClipMetadata | null> {
  const res = await queryDb<{
    camera_id: string;
    file_name: string;
    stored_file_name: string;
    storage_backend: "s3" | "local";
    s3_bucket: string | null;
    s3_key: string | null;
    container: string | null;
    mime_type: string;
    size_bytes: string | number;
    uploaded_at: Date;
  }>(
    "SELECT camera_id, file_name, stored_file_name, storage_backend, s3_bucket, s3_key, container, mime_type, size_bytes, uploaded_at FROM camera_uploads WHERE camera_id = $1 ORDER BY uploaded_at DESC LIMIT 1",
    [cameraId]
  );
  if (res.rows.length === 0) return null;
  const r = res.rows[0];
  return {
    cameraId: r.camera_id,
    fileName: r.file_name,
    storedFileName: r.stored_file_name,
    storageBackend: r.storage_backend,
    s3Bucket: r.s3_bucket ?? undefined,
    s3Key: r.s3_key ?? undefined,
    container: r.container ?? undefined,
    mimeType: r.mime_type,
    sizeBytes: Number(r.size_bytes),
    uploadedAt: new Date(r.uploaded_at).toISOString(),
    url: `/api/ahead/cameras/${r.camera_id}/clip?stream=1&v=${new Date(
      r.uploaded_at
    ).getTime()}`,
  };
}

export async function deleteClipsForCameraInDb(cameraId: string): Promise<void> {
  await queryDb("DELETE FROM camera_uploads WHERE camera_id = $1", [cameraId]);
  await queryDb("DELETE FROM video_analysis_jobs WHERE camera_id = $1", [cameraId]);
}

function mapJobRow(r: {
  job_id: string;
  camera_id: string;
  clip_file_name: string;
  recording_timestamp: Date | null;
  status: VideoAnalysisJob["status"];
  progress_pct: number;
  created_at: Date;
  started_at: Date | null;
  finished_at: Date | null;
  processing_duration_ms: number | null;
  error_message: string | null;
  technical_error: string | null;
  video_metadata_json: VideoAnalysisJob["videoMetadata"] | null;
  analysis_parameters_json: VideoAnalysisJob["analysisParameters"] | null;
  detections_json: Record<string, number> | null;
  speed_metrics_json: NonNullable<VideoAnalysisJob["results"]>["speedMetrics"] | null;
  density_clustering_json: NonNullable<VideoAnalysisJob["results"]>["densityAndClustering"] | null;
  temporal_analysis_json: NonNullable<VideoAnalysisJob["results"]>["temporalAnalysis"] | null;
  quality_warnings_json: string[] | null;
  evidence_frames_json: NonNullable<VideoAnalysisJob["results"]>["evidenceFrames"] | null;
  review_status: VideoAnalysisJob["reviewStatus"] | null;
  operator_note: string | null;
  reviewed_by: string | null;
  reviewed_at: Date | null;
}): VideoAnalysisJob {
  const hasResults = Boolean(r.detections_json || r.speed_metrics_json || r.evidence_frames_json);
  const totalDetections = r.detections_json
    ? Object.values(r.detections_json).reduce((sum, n) => sum + Number(n), 0)
    : 0;

  return {
    jobId: r.job_id,
    cameraId: r.camera_id,
    clipFileName: r.clip_file_name,
    recordingTimestamp: r.recording_timestamp
      ? new Date(r.recording_timestamp).toISOString()
      : undefined,
    status: r.status,
    progressPct: r.progress_pct,
    createdAt: new Date(r.created_at).toISOString(),
    startedAt: r.started_at ? new Date(r.started_at).toISOString() : undefined,
    finishedAt: r.finished_at ? new Date(r.finished_at).toISOString() : undefined,
    processingDurationMs: r.processing_duration_ms ?? undefined,
    error: r.error_message,
    technicalError: r.technical_error,
    reviewStatus: r.review_status ?? "pending_operator_review",
    operatorNote: r.operator_note ?? undefined,
    reviewedBy: r.reviewed_by ?? undefined,
    reviewedAt: r.reviewed_at ? new Date(r.reviewed_at).toISOString() : undefined,
    videoMetadata: r.video_metadata_json ?? undefined,
    analysisParameters: r.analysis_parameters_json ?? undefined,
    results: hasResults
      ? {
        totalFrameDetections: totalDetections,
        detectionsByClass: r.detections_json ?? {},
        approximateUniqueTracksByClass: {},
        detectionTimeRanges: [],
        qualityWarnings: r.quality_warnings_json ?? [],
        visibilityAssessment: "Visibility distance in metres not assessed",
        supportedClasses: ["person", "bicycle", "car", "motorcycle", "bus", "truck"],
        doesNotDetect: [],
        evidenceFrames: r.evidence_frames_json ?? [],
        sampledFrames: [],
        speedMetrics: r.speed_metrics_json ?? undefined,
        densityAndClustering: r.density_clustering_json ?? undefined,
        temporalAnalysis: r.temporal_analysis_json ?? undefined,
      }
      : undefined,
  };
}

export async function persistJobToStore(job: VideoAnalysisJob): Promise<void> {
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
      started_at = COALESCE(EXCLUDED.started_at, video_analysis_jobs.started_at),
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
  const res = await queryDb(
    "SELECT * FROM video_analysis_jobs WHERE job_id = $1 LIMIT 1",
    [jobId]
  );
  if (res.rows.length === 0) return null;
  return mapJobRow(res.rows[0] as Parameters<typeof mapJobRow>[0]);
}

export async function getLatestCameraJobFromStore(
  cameraId: string
): Promise<VideoAnalysisJob | null> {
  const res = await queryDb(
    "SELECT * FROM video_analysis_jobs WHERE camera_id = $1 ORDER BY created_at DESC LIMIT 1",
    [cameraId]
  );
  if (res.rows.length === 0) return null;
  return mapJobRow(res.rows[0] as Parameters<typeof mapJobRow>[0]);
}

export async function saveWeatherToDb(obs: WeatherObservation): Promise<void> {
  await queryDb(
    `INSERT INTO weather_observations (
      zone_id, centroid_lat, centroid_lng, status, source, observed_at, fetched_at,
      ttl_seconds, temperature_c, humidity_pct, visibility_meters, wind_speed_ms,
      wind_direction_deg, rainfall_mm_1h, weather_condition, weather_description,
      fog_mist_reported, forecast_summary, error_message
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)`,
    [
      obs.zoneId,
      obs.centroid[0],
      obs.centroid[1],
      obs.status,
      obs.source,
      obs.observedAt,
      obs.fetchedAt,
      obs.ttlSeconds,
      obs.temperatureC,
      obs.humidityPct,
      obs.visibilityMeters,
      obs.windSpeedMs,
      obs.windDirectionDeg,
      obs.rainfallMm1h,
      obs.weatherCondition,
      obs.weatherDescription,
      obs.fogMistReported,
      obs.forecastSummary,
      obs.error ?? null,
    ]
  );
}

export async function getLatestWeatherFromDb(
  zoneId: string
): Promise<WeatherObservation | null> {
  if (!isDatabaseConfigured()) {
    return null;
  }
  const res = await queryDb<{
    zone_id: string;
    centroid_lat: number;
    centroid_lng: number;
    status: WeatherObservation["status"];
    source: string;
    observed_at: Date | null;
    fetched_at: Date;
    ttl_seconds: number;
    temperature_c: number | null;
    humidity_pct: number | null;
    visibility_meters: number | null;
    wind_speed_ms: number | null;
    wind_direction_deg: number | null;
    rainfall_mm_1h: number | null;
    weather_condition: string | null;
    weather_description: string | null;
    fog_mist_reported: boolean;
    forecast_summary: string | null;
    error_message: string | null;
  }>(
    "SELECT * FROM weather_observations WHERE zone_id = $1 ORDER BY fetched_at DESC LIMIT 1",
    [zoneId]
  );
  if (res.rows.length === 0) return null;
  const r = res.rows[0];
  return {
    zoneId: r.zone_id,
    centroid: [r.centroid_lat, r.centroid_lng],
    status: r.status,
    isStale: false,
    source: r.source,
    observedAt: r.observed_at ? new Date(r.observed_at).toISOString() : null,
    fetchedAt: new Date(r.fetched_at).toISOString(),
    ttlSeconds: r.ttl_seconds,
    temperatureC: r.temperature_c,
    humidityPct: r.humidity_pct,
    visibilityMeters: r.visibility_meters,
    windSpeedMs: r.wind_speed_ms,
    windDirectionDeg: r.wind_direction_deg,
    rainfallMm1h: r.rainfall_mm_1h,
    weatherCondition: r.weather_condition,
    weatherDescription: r.weather_description,
    fogMistReported: r.fog_mist_reported,
    forecastSummary: r.forecast_summary,
    error: r.error_message,
  };
}

export async function persistCorridorToStore(session: CorridorSession): Promise<void> {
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

    const allRecs = [
      ...a.recommendedImmediateMeasures,
      ...a.recommendedPreventiveMeasures,
      ...a.suggestedAuthorityActions,
    ];
    for (const rec of allRecs) {
      await queryDb(
        `INSERT INTO response_recommendations (
          id, assessment_id, priority, action, target_authority, affected_location,
          reason, timeframe, supporting_evidence, decision, decided_by, decided_at, operator_note
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
        ON CONFLICT (id) DO UPDATE SET
          decision = EXCLUDED.decision,
          decided_by = EXCLUDED.decided_by,
          decided_at = EXCLUDED.decided_at,
          operator_note = EXCLUDED.operator_note`,
        [
          rec.id,
          assessId,
          rec.priority,
          rec.action,
          rec.targetAudience,
          rec.affectedLocation ?? null,
          rec.reason ?? null,
          rec.timeframe ?? null,
          rec.supportingEvidence,
          rec.decision,
          rec.decidedBy ?? null,
          rec.decidedAt ?? null,
          rec.operatorNote ?? null,
        ]
      );
    }
  }
  getTopoCache().corridors = undefined;
}

function mapCorridorRow(r: {
  session_id: string;
  title: string;
  highway_id: string;
  zone_id: string;
  direction: string;
  status: CorridorSession["status"];
  camera_slots_json: CorridorCameraInput[];
  comparisons_json: CorridorSession["upstreamToDownstreamSummary"] | null;
  created_by: string;
  created_at: Date;
  error_message: string | null;
  full_assessment_json: GroqCorridorAssessment | null;
}): CorridorSession {
  return {
    sessionId: r.session_id,
    title: r.title,
    highwayId: r.highway_id,
    zoneId: r.zone_id,
    direction: r.direction,
    status: r.status,
    cameras: r.camera_slots_json,
    weather: null,
    upstreamToDownstreamSummary: r.comparisons_json ?? undefined,
    groqAssessment: r.full_assessment_json ?? null,
    createdBy: r.created_by,
    createdAt: new Date(r.created_at).toISOString(),
    error: r.error_message,
  };
}

export async function getCorridorFromStore(
  sessionId: string
): Promise<CorridorSession | null> {
  const res = await queryDb(
    `SELECT cs.*, ra.full_assessment_json
     FROM corridor_sessions cs
     LEFT JOIN risk_assessments ra ON ra.session_id = cs.session_id
     WHERE cs.session_id = $1
     LIMIT 1`,
    [sessionId]
  );
  if (res.rows.length === 0) return null;
  return mapCorridorRow(res.rows[0] as Parameters<typeof mapCorridorRow>[0]);
}

export async function listCorridorsFromStore(): Promise<CorridorSession[]> {
  if (!isDatabaseConfigured()) {
    return [];
  }
  const cache = getTopoCache();
  if (cache.corridors && cache.corridors.expiresAt > Date.now()) {
    return cache.corridors.value;
  }
  const res = await queryDb(
    `SELECT cs.*, ra.full_assessment_json
     FROM corridor_sessions cs
     LEFT JOIN risk_assessments ra ON ra.session_id = cs.session_id
     ORDER BY cs.created_at DESC`
  );
  const value = res.rows.map((r) =>
    mapCorridorRow(r as Parameters<typeof mapCorridorRow>[0])
  );
  cache.corridors = { value, expiresAt: Date.now() + TOPOLOGY_TTL_MS };
  return value;
}

export async function updateRecommendationDecisionInDb(params: {
  sessionId: string;
  recommendationId: string;
  decision: RecommendationDecision;
  actor: string;
  operatorNote?: string;
}): Promise<CorridorSession | null> {
  const corridor = await getCorridorFromStore(params.sessionId);
  if (!corridor || !corridor.groqAssessment) return null;
  const nowIso = new Date().toISOString();

  const updateList = (list: GroqCorridorAssessment["recommendedImmediateMeasures"]) =>
    list.map((item) =>
      item.id === params.recommendationId
        ? {
          ...item,
          decision: params.decision,
          decidedBy: params.actor,
          decidedAt: nowIso,
          operatorNote: params.operatorNote ?? item.operatorNote,
        }
        : item
    );

  const updated: CorridorSession = {
    ...corridor,
    groqAssessment: {
      ...corridor.groqAssessment,
      recommendedImmediateMeasures: updateList(
        corridor.groqAssessment.recommendedImmediateMeasures
      ),
      recommendedPreventiveMeasures: updateList(
        corridor.groqAssessment.recommendedPreventiveMeasures
      ),
      suggestedAuthorityActions: updateList(
        corridor.groqAssessment.suggestedAuthorityActions
      ),
    },
  };

  await persistCorridorToStore(updated);
  return updated;
}

export async function recordAuditToStore(params: {
  actor: string;
  action: string;
  zoneId: string;
  sessionId?: string;
  details: string;
  dataSource: DataSourceLabel;
}): Promise<AuditEventRecord> {
  const record: AuditEventRecord = {
    id: `aud-${crypto.randomUUID().slice(0, 8)}`,
    timestamp: new Date().toISOString(),
    actor: params.actor,
    action: params.action,
    zoneId: params.zoneId,
    sessionId: params.sessionId,
    details: params.details,
    dataSource: params.dataSource,
  };
  await queryDb(
    `INSERT INTO audit_events (id, timestamp, actor, action, zone_id, session_id, data_source, details)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [
      record.id,
      record.timestamp,
      record.actor,
      record.action,
      record.zoneId,
      record.sessionId ?? null,
      record.dataSource,
      record.details,
    ]
  );
  getTopoCache().audit = undefined;
  return record;
}

export async function listAuditFromStore(): Promise<AuditEventRecord[]> {
  if (!isDatabaseConfigured()) {
    return listTraceForRun(null)
      .slice()
      .reverse()
      .map((t) => ({
        id: t.id,
        timestamp: t.occurredAt,
        actor: t.sourceType === "simulated" ? "Simulation Orchestrator" : "Event Pipeline",
        action: t.title,
        zoneId: "zone-b",
        sessionId: t.simulationRunId ?? undefined,
        details: t.explanation,
        dataSource: t.sourceType === "simulated" ? "Demo / Simulated" : "Actual API Data",
      }));
  }
  const cache = getTopoCache();
  if (cache.audit && cache.audit.expiresAt > Date.now()) {
    return cache.audit.value;
  }
  const res = await queryDb<{
    id: string;
    timestamp: Date;
    actor: string;
    action: string;
    zone_id: string;
    session_id: string | null;
    data_source: DataSourceLabel;
    details: string;
  }>(
    "SELECT id, timestamp, actor, action, zone_id, session_id, data_source, details FROM audit_events ORDER BY timestamp DESC LIMIT 200"
  );
  const value = res.rows.map((r) => ({
    id: r.id,
    timestamp: new Date(r.timestamp).toISOString(),
    actor: r.actor,
    action: r.action,
    zoneId: r.zone_id,
    sessionId: r.session_id ?? undefined,
    dataSource: r.data_source,
    details: r.details,
  }));
  cache.audit = { value, expiresAt: Date.now() + TOPOLOGY_TTL_MS };
  return value;
}

export async function getPublishedDriverWarnings(): Promise<DriverWarningSummary[]> {
  if (!isDatabaseConfigured()) {
    return listWarnings()
      .filter((w) => w.status === "published" || w.status === "approved")
      .map((w) => ({
        id: w.warningId,
        highwayCode: w.highwayCode,
        segmentId: w.segmentId,
        segmentName: w.segmentName,
        severity: w.severity === "high" || w.severity === "warning" ? "warning" : "advisory",
        headline: w.headline,
        recommendedAction: w.recommendedAction,
        status: "published" as const,
        lastUpdatedAt: w.createdAt,
        isSimulated: w.isSimulated,
      }));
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
