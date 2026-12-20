export type UserRole =
  | "highway_admin"
  | "zone_operator"
  | "field_responder"
  | "driver";

export type DataSourceType =
  | "simulated"
  | "prerecorded"
  | "uploaded_dev_clip"
  | "authorized_live";

export type FreshnessState =
  | "Fresh"
  | "Delayed"
  | "Stale"
  | "Unreliable"
  | "Offline";

export interface Organization {
  id: string;
  name: string;
  code: string;
  isSimulated: boolean;
}

export interface Highway {
  id: string;
  organizationId: string;
  code: string;
  name: string;
  isSimulated: boolean;
}

export interface Zone {
  id: string;
  highwayId: string;
  name: string;
  corridorRange: string;
  description: string;
  center: [number, number];
  polygon: [number, number][];
  isSimulated: boolean;
}

export interface RoadSegment {
  id: string;
  highwayId: string;
  zoneId: string;
  name: string;
  direction: string;
  upstreamSegmentIds: string[];
  downstreamSegmentIds: string[];
  coordinates: [number, number][];
  riskLevel: "normal" | "elevated" | "high";
  isSimulated: boolean;
}

export type CameraConnectionStatus =
  | "online"
  | "delayed"
  | "stale"
  | "offline"
  | "unreliable";

export interface CameraObservationSummary {
  vehicleDensity: "low" | "moderate" | "high" | "unknown";
  relativeMovement: "fast" | "slowing" | "stationary" | "unknown";
  fogIndicator: "clear" | "haze" | "dense_fog" | "unknown";
  imageQuality: "good" | "degraded" | "unusable";
  observedAt: string;
}

export interface Camera {
  id: string;
  highwayId: string;
  zoneId: string;
  segmentId: string;
  name: string;
  locationLabel: string;
  lat: number;
  lng: number;
  sourceType: DataSourceType;
  connectionStatus: CameraConnectionStatus;
  calibratedForSpeed: boolean;
  lastUpdatedAt: string;
  reliabilityNote: string;
  observationSummary: CameraObservationSummary;
  isSimulated: boolean;
}

export interface OperationalAlert {
  id: string;
  highwayId: string;
  zoneId: string;
  segmentId: string;
  cameraIds: string[];
  title: string;
  severity: "high" | "medium" | "low";
  status: "new" | "pending_verification" | "confirmed" | "escalated" | "patrol_sent" | "cleared";
  lat: number;
  lng: number;
  summary: string;
  reportedAt: string;
  isSimulated: boolean;
}

export interface UserScope {
  organizationId: string;
  highwayId: string;
  zoneIds: string[];
  responderUnitId?: string;
}

export interface UserAccount {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  roleLabel: string;
  scope: UserScope;
  isDemoAccount: boolean;
}

export interface SessionPayload {
  userId: string;
  email: string;
  name: string;
  role: UserRole;
  scope: UserScope;
  issuedAt: number;
  expiresAt: number;
}

export interface ResponderTaskSummary {
  id: string;
  responderUnitId: string;
  title: string;
  zoneId: string;
  segmentName: string;
  priority: "high" | "medium" | "low";
  status: "Assigned" | "Accepted" | "En Route" | "Arrived" | "Resolved";
  assignedAt: string;
  notes: string;
  isSimulated: boolean;
}

export interface DriverWarningSummary {
  id: string;
  highwayCode: string;
  segmentId: string;
  segmentName: string;
  severity: "advisory" | "warning";
  headline: string;
  recommendedAction: string;
  status: "published" | "expired";
  lastUpdatedAt: string;
  isSimulated: boolean;
}

export interface DevClipMetadata {
  cameraId: string;
  fileName: string;
  storedFileName?: string;
  storageBackend?: "s3" | "local";
  s3Bucket?: string;
  s3Key?: string;
  container?: string;
  mimeType: string;
  sizeBytes: number;
  uploadedAt: string;
  url: string;
}

export type VideoAnalysisStatus =
  | "queued"
  | "processing"
  | "completed"
  | "completed_with_warnings"
  | "failed";

export type OperatorReviewStatus =
  | "pending_operator_review"
  | "confirmed_by_operator"
  | "flagged_for_followup"
  | "dismissed_by_operator";

export interface EvidenceFrame {
  filename: string;
  timestampSec: number;
  timestampLabel: string;
  detectionCount: number;
  countsByClass: Record<string, number>;
  qualityFlags: string[];
}

export interface SampledFrameRecord {
  sampleIndex: number;
  frameIndex: number;
  timestampSec: number;
  timestampLabel: string;
  detectionCount: number;
  countsByClass: Record<string, number>;
  qualityFlags: string[];
  isNearDuplicate: boolean;
  brightness: number;
  sharpness: number;
}

export interface VideoAnalysisJob {
  jobId: string;
  cameraId: string;
  clipFileName: string;
  recordingTimestamp?: string;
  status: VideoAnalysisStatus;
  progressPct: number;
  createdAt: string;
  startedAt?: string;
  finishedAt?: string;
  processingDurationMs?: number;
  error?: string | null;
  technicalError?: string | null;
  reviewStatus?: OperatorReviewStatus;
  operatorNote?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  videoMetadata?: {
    container: string;
    width: number;
    height: number;
    fps: number;
    totalFrames: number;
    durationSec: number;
  };
  analysisParameters?: {
    modelName: string;
    modelFramework: string;
    sampleIntervalSec: number;
    sampledFrameCount: number;
    usableFrameCount: number;
    confidenceThreshold: number;
    trackingMethod: string;
    calibrationMetersPerPixel?: number | null;
  };
  results?: {
    totalFrameDetections: number;
    detectionsByClass: Record<string, number>;
    approximateUniqueTracksByClass: Record<string, number>;
    totalUniqueTrackedObjects?: number;
    detectionTimeRanges: string[];
    qualityWarnings: string[];
    visibilityAssessment: string;
    supportedClasses: string[];
    doesNotDetect: string[];
    evidenceFrames: EvidenceFrame[];
    sampledFrames: SampledFrameRecord[];
    speedMetrics?: {
      calibrated: boolean;
      calibrationMetersPerPixel: number | null;
      estimatedAvgSpeedKmh: number | null;
      estimatedMinSpeedKmh: number | null;
      estimatedMaxSpeedKmh: number | null;
      speedVariation: string;
      relativeMovementTrend: "accelerating" | "steady" | "slowing" | "sudden_slowing" | "stationary" | "insufficient_data";
      suddenSlowingDetected: boolean;
      meanPixelDisplacementPerSec: number | null;
    };
    densityAndClustering?: {
      peakVehiclesPerFrame: number;
      meanVehiclesPerFrame: number;
      densityTrend: "increasing" | "stable" | "decreasing" | "insufficient_data";
      clusterCountMax: number;
      meanNormalizedSpacing: number | null;
      spacingTrend: "compressing" | "stable" | "expanding" | "insufficient_data";
      queueFormationDetected: boolean;
      queuePersistenceFrames: number;
    };
    temporalAnalysis?: {
      degradedVisibilityFrames: number;
      visibilityDegraded: boolean;
      meanBrightness: number;
      meanContrast: number;
      meanSharpness: number;
      nearDuplicateFrames: number;
    };
  };
}

export interface WeatherObservation {
  zoneId: string;
  centroid: [number, number];
  status: "ok" | "stale" | "unconfigured" | "unavailable";
  isStale: boolean;
  source: string;
  observedAt: string | null;
  fetchedAt: string;
  ttlSeconds: number;
  temperatureC: number | null;
  humidityPct: number | null;
  visibilityMeters: number | null;
  windSpeedMs: number | null;
  windDirectionDeg: number | null;
  rainfallMm1h: number | null;
  weatherCondition: string | null;
  weatherDescription: string | null;
  fogMistReported: boolean;
  forecastSummary: string | null;
  error?: string | null;
}

export interface CustomZoneRecord extends Zone {
  associatedCameraIds: string[];
  createdBy: string;
  createdAt: string;
}

export interface CorridorCameraInput {
  cameraId: string;
  orderIndex: number; // 0 = upstream, 1 = midstream, 2 = downstream
  zoneId: string;
  segmentId: string;
  recordingTimestamp: string;
  sourceMode: "uploaded_clip" | "rtsp_stream";
  jobId: string | null;
}

export type RecommendationDecision =
  | "pending"
  | "in_progress"
  | "completed"
  | "dismissed"
  | "approved"
  | "rejected"
  | "escalated";

export interface GroqRecommendationItem {
  id: string;
  priority: "immediate" | "preventive" | "responder" | "low" | "medium" | "high" | "critical";
  action: string;
  targetAudience: string;
  affectedLocation?: string;
  reason?: string;
  timeframe?: string;
  supportingEvidence: string;
  decision: RecommendationDecision;
  decidedBy?: string;
  decidedAt?: string;
  operatorNote?: string;
}

export interface GroqCorridorAssessment {
  executiveAssessment: string;
  crossCameraAnalysis: string;
  weatherRiskAssessment: string;
  trafficBehaviourAnalysis: string;
  trafficDensityAndCongestion?: string;
  movementAndSpeedTrends?: string;
  crossCameraCorrelation: string;
  upstreamDownstreamImpact?: string;
  potentialDevelopingHazards: Array<{
    hazard: string;
    category?: "detected" | "possible_risk";
    supportingEvidence: string;
    confidence: "low" | "medium" | "high";
  }>;
  riskSeverity: "low" | "moderate" | "high" | "critical" | "uncertain";
  confidence: "low" | "medium" | "high";
  affectedSegment?: string;
  urgency?: string;
  contributingFactors?: string[];
  recommendedImmediateMeasures: GroqRecommendationItem[];
  recommendedPreventiveMeasures: GroqRecommendationItem[];
  suggestedAuthorityActions: GroqRecommendationItem[];
  evidenceLinks: Array<{ conclusion: string; evidence: string }>;
  observedFacts?: string[];
  aiInferences?: string[];
  limitations?: string[];
  // Senior Highway Safety Intelligence Analyst structured fields
  keyObservations?: Array<{
    title: string;
    finding: string;
    operationalSignificance: string;
    location: string;
    severity: "LOW" | "MODERATE" | "HIGH";
  }>;
  weatherAssessmentDetail?: {
    condition: string;
    roadSafetyImpact: string;
    weatherRisk: "LOW" | "MODERATE" | "HIGH";
  };
  trafficAssessmentDetail?: {
    trafficPattern: string;
    congestionStatus: string;
    criticalLocations: string[];
    trend: "IMPROVING" | "STABLE" | "DETERIORATING" | "UNCERTAIN";
  };
  dataQualityNotes?: string[];
  monitoringPriority?: string;
  modelUsed: string;
  generatedAt: string;
}

export type DataSourceLabel =
  | "Actual API Data"
  | "Uploaded Video Analysis"
  | "Operator-Reported"
  | "Demo / Simulated";

export interface AuditEventRecord {
  id: string;
  timestamp: string;
  actor: string;
  action: string;
  zoneId: string;
  sessionId?: string;
  details: string;
  dataSource: DataSourceLabel;
}

export interface CorridorSession {
  sessionId: string;
  title: string;
  highwayId: string;
  direction: string;
  zoneId: string;
  createdBy: string;
  createdAt: string;
  status: "collecting_evidence" | "ready_for_reasoning" | "completed" | "failed";
  cameras: CorridorCameraInput[];
  weather: WeatherObservation | null;
  upstreamToDownstreamSummary?: {
    orderedCameraIds: string[];
    comparisons: string[];
    allCamerasValidated: boolean;
    validationErrors: string[];
  };
  groqAssessment?: GroqCorridorAssessment | null;
  error?: string | null;
}

// ============================================================================
// AHEAD Navigation, Route Matching, Hazard Correlation & Coordinated Simulation
// Compatible with existing Amazon RDS PostgreSQL schema & Mappls provider.
// ============================================================================

export type HazardCategory =
  | "fog_advisory"
  | "traffic_slowing"
  | "possible_queue"
  | "potential_cluster"
  | "confirmed_incident"
  | "potential_hazard_review"
  | "camera_unavailable"
  | "normal_observation";

export type WarningLifecycleStatus =
  | "detected"
  | "candidate"
  | "pending_operator_review"
  | "approved"
  | "published"
  | "resolved"
  | "expired"
  | "dismissed";

export type ObservationFreshness = "fresh" | "delayed" | "stale" | "unknown";

export type RouteMatchStatus =
  | "matched"
  | "ambiguous"
  | "unmatched"
  | "wrong_direction"
  | "invalid_geometry";

export type RouteRelevanceStatus =
  | "on_route"
  | "ahead_on_route"
  | "behind_driver"
  | "near_route"
  | "wrong_direction"
  | "not_on_route"
  | "stale_observation"
  | "low_confidence"
  | "ambiguous_match";

export type DeliveryStatus =
  | "created"
  | "queued"
  | "sent"
  | "acknowledged"
  | "failed"
  | "expired";

export interface GeoCoord {
  lat: number;
  lng: number;
}

export interface RouteSegmentMatch {
  segmentId: string;
  segmentName: string;
  direction: string;
  orderIndex: number;
  startDistanceM: number;
  endDistanceM: number;
  matchConfidence: number;
  bearingDeg: number;
}

export interface DriverRouteSession {
  sessionId: string;
  subjectId?: string | null;
  label: string;
  mode: "live" | "simulation";
  simulationRunId: string | null;
  status: "active" | "ended";
  originLabel: string;
  origin: GeoCoord;
  destinationLabel: string;
  destination: GeoCoord;
  routeProvider: string;
  routePath: GeoCoord[];
  distanceMeters: number | null;
  durationSeconds: number | null;
  currentPosition: GeoCoord;
  currentHeadingDeg: number;
  currentSegmentId: string | null;
  currentDirection: string | null;
  routeMatchStatus: "pending" | "matched" | "partial" | "unmatched";
  matchedSegments: RouteSegmentMatch[];
  createdAt: string;
  updatedAt: string;
  endedAt: string | null;
}

export interface CameraSignalObservation {
  observationId: string;
  cameraId: string;
  segmentId: string;
  zoneId: string;
  direction: string;
  lat: number;
  lng: number;
  observedAt: string;
  freshness: ObservationFreshness;
  sourceType: DataSourceType;
  hazardCategory: HazardCategory;
  fogIndicator: "clear" | "haze" | "dense_fog" | "unknown";
  imageQuality: "good" | "degraded" | "unusable";
  relativeMovement: "fast" | "slowing" | "stationary" | "unknown";
  vehicleDensity: "low" | "moderate" | "high" | "unknown";
  score: number;
  confidence: number;
  evidenceRef: string | null;
  simulationRunId: string | null;
  isSimulated: boolean;
  note: string;
}

export interface HazardCandidateRecord {
  hazardId: string;
  correlationKey: string;
  hazardCategory: HazardCategory;
  severity: "info" | "advisory" | "warning" | "high";
  status: WarningLifecycleStatus;
  title: string;
  summary: string;
  recommendedAction: string;
  zoneId: string;
  segmentId: string;
  segmentName: string;
  direction: string;
  lat: number;
  lng: number;
  cameraIds: string[];
  observationIds: string[];
  observationCount: number;
  confidence: number;
  freshness: ObservationFreshness;
  evidenceRef: string | null;
  sourceType: DataSourceType;
  simulationRunId: string | null;
  isSimulated: boolean;
  firstObservedAt: string;
  lastObservedAt: string;
  updatedAt: string;
  expiresAt: string;
  approvedBy?: string | null;
  approvedAt?: string | null;
  operatorNote?: string | null;
  rejectionReason?: string | null;
}

export interface DriverRouteWarning {
  warningId: string;
  hazardId: string;
  sessionId: string;
  highwayCode: string;
  hazardCategory: HazardCategory;
  severity: "advisory" | "warning" | "high";
  headline: string;
  message: string;
  recommendedAction: string;
  segmentId: string;
  segmentName: string;
  direction: string;
  lat: number;
  lng: number;
  routeRelevance: RouteRelevanceStatus;
  distanceAheadMeters: number | null;
  etaSeconds: number | null;
  confidence: number;
  freshness: ObservationFreshness;
  sourceType: DataSourceType;
  evidenceRef: string | null;
  status: WarningLifecycleStatus;
  approvalMode: "simulation_auto_dispatch" | "operator_approved" | "pending_review";
  deliveryStatus: DeliveryStatus;
  deliveryAttempts: number;
  deliveryError: string | null;
  observedAt: string;
  createdAt: string;
  deliveredAt: string | null;
  acknowledgedAt: string | null;
  expiresAt: string;
  simulationRunId: string | null;
  isSimulated: boolean;
  relevanceExplanation: string;
}

export type TraceStage =
  | "route_selected"
  | "driver_movement_started"
  | "camera_observation_received"
  | "signal_analysed"
  | "evidence_quality_checked"
  | "observations_correlated"
  | "candidate_hazard_created"
  | "direction_checked"
  | "route_relevance_evaluated"
  | "approval_policy_applied"
  | "warning_persisted"
  | "notification_attempted"
  | "driver_ui_updated"
  | "hazard_resolved_or_expired";

export type TraceStatus =
  | "pending"
  | "running"
  | "completed"
  | "skipped"
  | "failed"
  | "unknown";

export interface SystemTraceEvent {
  id: string;
  simulationRunId: string | null;
  stage: TraceStage;
  status: TraceStatus;
  title: string;
  explanation: string;
  sourceType: DataSourceType | "weather_api" | "system";
  cameraId?: string | null;
  segmentId?: string | null;
  hazardId?: string | null;
  warningId?: string | null;
  evidenceRef?: string | null;
  reason?: string | null;
  occurredAt: string;
}

export interface ScenarioPathNode {
  atSeconds: number;
  lat: number;
  lng: number;
  segmentId: string;
  direction: string;
}

export interface ScenarioObservationStep {
  stepKey: string;
  atSeconds: number;
  cameraId: string;
  segmentId: string;
  direction: string;
  hazardCategory: HazardCategory;
  fogIndicator: "clear" | "haze" | "dense_fog" | "unknown";
  imageQuality: "good" | "degraded" | "unusable";
  relativeMovement: "fast" | "slowing" | "stationary" | "unknown";
  vehicleDensity: "low" | "moderate" | "high" | "unknown";
  score: number;
  confidence: number;
  evidenceRef: string;
  note: string;
}

export interface SimulationScenario {
  scenarioId: string;
  version: number;
  name: string;
  tagline: string;
  description: string;
  highlights: string[];
  isSimulated: true;
  durationSeconds: number;
  originLabel: string;
  destinationLabel: string;
  path: ScenarioPathNode[];
  cameraIds: string[];
  steps: ScenarioObservationStep[];
}

export type SimulationStatus =
  | "created"
  | "validating"
  | "ready"
  | "running"
  | "paused"
  | "stopped"
  | "completed"
  | "failed";

export interface SimulationRun {
  simulationRunId: string;
  scenarioId: string;
  scenarioName: string;
  sessionId: string | null;
  status: SimulationStatus;
  isSimulated: true;
  simulationTimeSeconds: number;
  durationSeconds: number;
  processedStepKeys: string[];
  lastProcessedStepKey: string | null;
  currentPosition: GeoCoord | null;
  currentHeadingDeg: number;
  currentSegmentId: string | null;
  currentDirection: string | null;
  observationCount: number;
  hazardCount: number;
  warningCount: number;
  persistenceMode: "rds_postgresql" | "local_memory_fallback";
  deliveryTransport: "sse" | "polling";
  createdBy: string;
  createdAt: string;
  startedAt: string | null;
  updatedAt: string;
  endedAt: string | null;
  error: string | null;
  validationErrors: string[];
}

export interface DemoWaypoint {
  id: string;
  label: string;
  sublabel: string;
  lat: number;
  lng: number;
  segmentId: string;
  direction: string;
  kmMarker: number;
}
