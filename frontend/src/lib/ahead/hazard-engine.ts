import crypto from "node:crypto";
import { publishDelivery } from "@/lib/ahead/delivery";
import {
  getOperationsState,
  saveDeliveryAttempt,
  saveDriverWarning,
  saveHazardIncident,
  saveTraceEvent,
} from "@/lib/ahead/operations-store";
import {
  classifyFreshness,
  evaluateRouteRelevance,
  matchPointToDirectedSegment,
  normalizeDir,
} from "@/lib/ahead/route-matching";
import {
  withOppositeCarriagewaySegments,
  withOppositeDemoCameras,
} from "@/lib/ahead/topology";
import type {
  CameraSignalObservation,
  DataSourceType,
  DriverRouteWarning,
  HazardCandidateRecord,
  HazardCategory,
  RoadSegment,
  SystemTraceEvent,
} from "@/lib/ahead/types";

const CORRELATION_WINDOW_MS = 1000 * 60 * 3;
const WARNING_TTL_MS = 1000 * 60 * 5;

async function emitTrace(
  params: Omit<SystemTraceEvent, "id" | "occurredAt">
): Promise<SystemTraceEvent> {
  const evt: SystemTraceEvent = {
    ...params,
    id: `tr-${crypto.randomUUID().slice(0, 8)}`,
    occurredAt: new Date().toISOString(),
  };
  await saveTraceEvent(evt);
  const channels = ["admin:global"];
  if (evt.simulationRunId) channels.push(`run:${evt.simulationRunId}`);
  publishDelivery(channels, {
    type: "trace_added",
    simulationRunId: evt.simulationRunId,
    sessionId: null,
    isSimulated: evt.sourceType === "simulated",
    payload: evt,
  });
  return evt;
}

function describeCategory(
  category: HazardCategory,
  segmentName: string,
  score: number
): {
  severity: HazardCandidateRecord["severity"];
  headline: string;
  summary: string;
  driverMessage: string;
  recommendedAction: string;
} {
  switch (category) {
    case "fog_advisory":
      return {
        severity: score >= 0.7 ? "warning" : "advisory",
        headline: `Reduced visibility indicator — ${segmentName}`,
        summary: `Image-quality fog indicator elevated (score ${score.toFixed(
          2
        )}). This is an uncalibrated visual contrast signal, not a measured visibility distance in metres.`,
        driverMessage:
          "Reduced visibility indicator reported ahead on your route. Slow down and use low-beam or fog lights.",
        recommendedAction:
          "Reduce speed gradually, switch on low-beam/fog lights, and keep extra following distance.",
      };
    case "traffic_slowing":
      return {
        severity: score >= 0.65 ? "warning" : "advisory",
        headline: `Traffic slowing ahead — ${segmentName}`,
        summary: `Relative camera movement indicates slowing traffic (score ${score.toFixed(
          2
        )}). No absolute km/h speed is claimed without camera calibration.`,
        driverMessage:
          "Traffic appears to be slowing ahead on your route. Ease off speed early.",
        recommendedAction:
          "Anticipate slower traffic ahead and prepare to decelerate smoothly.",
      };
    case "possible_queue":
      return {
        severity: "high",
        headline: `Possible queue formation — ${segmentName}`,
        summary: `Aggregate vehicle density and spacing trends suggest possible queue formation (score ${score.toFixed(
          2
        )}). This is a potential hazard, not a confirmed crash.`,
        driverMessage:
          "Possible stopped or queued traffic ahead on your route. Slow down now and watch for hazard lights.",
        recommendedAction:
          "Decelerate early, switch on hazard lights if stopping, and stay alert for queued vehicles.",
      };
    case "potential_cluster":
      return {
        severity: "high",
        headline: `Potential stopped-vehicle cluster — ${segmentName}`,
        summary: `Aggregate observations indicate a potential stopped-vehicle cluster (score ${score.toFixed(
          2
        )}). Do not treat as a confirmed collision without operator verification.`,
        driverMessage:
          "Potential stopped-vehicle cluster reported ahead on your route. Prepare to stop safely.",
        recommendedAction:
          "Reduce speed carefully and prepare to stop if lane blockage is encountered.",
      };
    case "confirmed_incident":
      return {
        severity: "high",
        headline: `Operator-confirmed incident — ${segmentName}`,
        summary: "Incident confirmed by an authorized control-room operator.",
        driverMessage:
          "Confirmed highway incident reported ahead on your route. Follow official guidance.",
        recommendedAction: "Slow down and follow lane/patrol instructions.",
      };
    case "camera_unavailable":
      return {
        severity: "info",
        headline: `Camera data unavailable — ${segmentName}`,
        summary:
          "Camera feed is offline or unusable. Missing camera data is treated as UNKNOWN, never SAFE.",
        driverMessage:
          "Road-condition camera coverage is temporarily unavailable ahead. Drive cautiously.",
        recommendedAction:
          "Do not assume clear conditions; maintain cautious speed and following distance.",
      };
    case "potential_hazard_review":
      return {
        severity: "warning",
        headline: `Potential hazard requiring review — ${segmentName}`,
        summary: `Observation score ${score.toFixed(
          2
        )} flagged for review. Potential hazard, not confirmed.`,
        driverMessage: "Potential road hazard reported ahead. Proceed with caution.",
        recommendedAction: "Stay alert and keep safe following distance.",
      };
    case "normal_observation":
    default:
      return {
        severity: "info",
        headline: `Routine observation — ${segmentName}`,
        summary: "No elevated fog or slowdown indicator in this observation.",
        driverMessage: "No hazard indicator detected.",
        recommendedAction: "Continue normal cautious driving.",
      };
  }
}

export interface ProcessCameraObservationInput {
  observationId?: string;
  stepKey?: string;
  cameraId: string;
  segmentId: string;
  direction?: string;
  observedAt: string;
  sourceType: DataSourceType;
  hazardCategory: HazardCategory;
  fogIndicator: CameraSignalObservation["fogIndicator"];
  imageQuality: CameraSignalObservation["imageQuality"];
  relativeMovement: CameraSignalObservation["relativeMovement"];
  vehicleDensity: CameraSignalObservation["vehicleDensity"];
  score: number;
  confidence: number;
  evidenceRef?: string | null;
  note?: string;
  /**
   * Server-only: populated exclusively by the backend simulation service.
   * External API requests cannot supply this field to bypass human approval.
   */
  verifiedSimulationRunId?: string | null;
  segments?: RoadSegment[];
}

export async function processCameraObservation(
  input: ProcessCameraObservationInput
): Promise<{
  accepted: boolean;
  deduplicated: boolean;
  observation: CameraSignalObservation | null;
  hazard: HazardCandidateRecord | null;
  publishedWarnings: DriverRouteWarning[];
  error?: string;
}> {
  const state = getOperationsState();
  const segments = withOppositeCarriagewaySegments(input.segments);
  const cameras = withOppositeDemoCameras();
  const segMap = new Map(segments.map((s) => [s.id, s]));
  const camMap = new Map(cameras.map((c) => [c.id, c]));

  const verifiedRun =
    input.verifiedSimulationRunId && state.runs.has(input.verifiedSimulationRunId)
      ? state.runs.get(input.verifiedSimulationRunId)!
      : null;
  const isSimulated = Boolean(verifiedRun?.isSimulated);
  const runId = verifiedRun?.simulationRunId ?? null;
  const sourceType: DataSourceType = isSimulated ? "simulated" : input.sourceType;

  // Idempotency guard
  const dedupKey = input.stepKey ? `${runId ?? "live"}:${input.stepKey}` : null;
  if (dedupKey && state.processedStepKeys.has(dedupKey)) {
    return {
      accepted: true,
      deduplicated: true,
      observation: null,
      hazard: null,
      publishedWarnings: [],
    };
  }
  if (dedupKey) state.processedStepKeys.add(dedupKey);

  const cam = camMap.get(input.cameraId);
  const seg = segMap.get(input.segmentId);
  const lat = cam?.lat ?? seg?.coordinates[0]?.[0] ?? NaN;
  const lng = cam?.lng ?? seg?.coordinates[0]?.[1] ?? NaN;
  const freshness = classifyFreshness(input.observedAt);
  const obsId = input.observationId ?? `obs-${crypto.randomUUID().slice(0, 8)}`;

  const obs: CameraSignalObservation = {
    observationId: obsId,
    cameraId: input.cameraId,
    segmentId: input.segmentId,
    zoneId: seg?.zoneId ?? cam?.zoneId ?? "unknown",
    direction: input.direction ?? seg?.direction ?? "Unknown",
    lat,
    lng,
    observedAt: input.observedAt,
    freshness: input.hazardCategory === "camera_unavailable" ? "unknown" : freshness,
    sourceType,
    hazardCategory: input.hazardCategory,
    fogIndicator: input.fogIndicator,
    imageQuality: input.imageQuality,
    relativeMovement: input.relativeMovement,
    vehicleDensity: input.vehicleDensity,
    score: input.score,
    confidence: input.confidence,
    evidenceRef: input.evidenceRef ?? null,
    simulationRunId: runId,
    isSimulated,
    note: input.note ?? "",
  };
  state.observations.set(obs.observationId, obs);

  // Stage 1: Observation received
  await emitTrace({
    simulationRunId: runId,
    stage: "camera_observation_received",
    status: "completed",
    title: "Camera observation received",
    explanation: `${isSimulated ? "Simulated" : "Incoming"} observation from ${
      obs.cameraId
    } on ${obs.segmentId} (${obs.direction}): ${obs.hazardCategory.replaceAll("_", " ")}.`,
    sourceType,
    cameraId: obs.cameraId,
    segmentId: obs.segmentId,
    evidenceRef: obs.evidenceRef,
  });

  // Stage 2: Evidence quality & freshness check
  if (obs.freshness === "stale" || obs.freshness === "unknown") {
    await emitTrace({
      simulationRunId: runId,
      stage: "evidence_quality_checked",
      status: "skipped",
      title: `Evidence ${obs.freshness.toUpperCase()} — not treated as safe`,
      explanation:
        obs.hazardCategory === "camera_unavailable"
          ? "Camera feed unavailable; recorded as UNKNOWN rather than clear/safe."
          : `Observation timestamp is ${obs.freshness.toUpperCase()}; skipped automated warning dispatch.`,
      sourceType,
      cameraId: obs.cameraId,
      segmentId: obs.segmentId,
      evidenceRef: obs.evidenceRef,
      reason: `Freshness state: ${obs.freshness}.`,
    });
    return { accepted: true, deduplicated: false, observation: obs, hazard: null, publishedWarnings: [] };
  }

  await emitTrace({
    simulationRunId: runId,
    stage: "evidence_quality_checked",
    status: "completed",
    title: "Evidence quality & freshness checked",
    explanation: `Freshness: ${obs.freshness.toUpperCase()}, image quality: ${
      obs.imageQuality
    }, confidence: ${obs.confidence.toFixed(2)}.`,
    sourceType,
    cameraId: obs.cameraId,
    segmentId: obs.segmentId,
    evidenceRef: obs.evidenceRef,
  });

  // Stage 3: Signal analysis
  const segMatch = matchPointToDirectedSegment({
    lat,
    lng,
    declaredSegmentId: obs.segmentId,
    declaredDirection: obs.direction,
    segments,
  });

  if (segMatch.status !== "matched" || !segMatch.segmentId) {
    await emitTrace({
      simulationRunId: runId,
      stage: "direction_checked",
      status: "failed",
      title: `Road match rejected: ${segMatch.status}`,
      explanation: segMatch.reason,
      sourceType,
      cameraId: obs.cameraId,
      segmentId: obs.segmentId,
      reason: segMatch.reason,
    });
    return {
      accepted: true,
      deduplicated: false,
      observation: obs,
      hazard: null,
      publishedWarnings: [],
      error: segMatch.reason,
    };
  }

  const matchedSeg = segMap.get(segMatch.segmentId)!;
  const desc = describeCategory(obs.hazardCategory, matchedSeg.name, obs.score);

  await emitTrace({
    simulationRunId: runId,
    stage: "signal_analysed",
    status: "completed",
    title:
      obs.hazardCategory === "normal_observation"
        ? "Routine visual analysed (clear)"
        : "Fog / traffic signal analysed",
    explanation: desc.summary,
    sourceType,
    cameraId: obs.cameraId,
    segmentId: matchedSeg.id,
    evidenceRef: obs.evidenceRef,
  });

  await emitTrace({
    simulationRunId: runId,
    stage: "direction_checked",
    status: "completed",
    title: "Road direction verified",
    explanation: segMatch.reason,
    sourceType,
    cameraId: obs.cameraId,
    segmentId: matchedSeg.id,
  });

  // Routine clear observations do not raise hazard candidates
  if (obs.hazardCategory === "normal_observation") {
    publishDelivery(["admin:global", ...(runId ? [`run:${runId}`] : [])], {
      type: "observation_processed",
      simulationRunId: runId,
      sessionId: null,
      isSimulated,
      payload: { observation: obs, hazard: null },
    });
    return { accepted: true, deduplicated: false, observation: obs, hazard: null, publishedWarnings: [] };
  }

  // Stage 4: Correlation across connected observations (no duplicates!)
  const correlationKey = `${runId ?? "live"}:${matchedSeg.id}:${normalizeDir(
    matchedSeg.direction
  )}:${obs.hazardCategory}`;
  const obsMs = new Date(obs.observedAt).getTime();
  const existing = Array.from(state.hazards.values()).find(
    (h) =>
      h.correlationKey === correlationKey &&
      h.status !== "resolved" &&
      h.status !== "expired" &&
      h.status !== "dismissed" &&
      Math.abs(obsMs - new Date(h.lastObservedAt).getTime()) <= CORRELATION_WINDOW_MS
  );

  const nowIso = new Date().toISOString();
  let hazard: HazardCandidateRecord;
  if (existing) {
    existing.observationIds.push(obs.observationId);
    if (!existing.cameraIds.includes(obs.cameraId)) existing.cameraIds.push(obs.cameraId);
    existing.observationCount += 1;
    existing.confidence = Math.max(existing.confidence, obs.confidence);
    existing.freshness = obs.freshness;
    existing.lastObservedAt = obs.observedAt;
    existing.updatedAt = nowIso;
    existing.expiresAt = new Date(Date.now() + WARNING_TTL_MS).toISOString();
    existing.evidenceRef = obs.evidenceRef ?? existing.evidenceRef;
    hazard = existing;
    await emitTrace({
      simulationRunId: runId,
      stage: "observations_correlated",
      status: "completed",
      title: "Correlated into existing hazard",
      explanation: `Merged observation into ${hazard.hazardId} (${hazard.observationCount} observations in window) to prevent duplicate driver warnings.`,
      sourceType,
      cameraId: obs.cameraId,
      segmentId: matchedSeg.id,
      hazardId: hazard.hazardId,
      evidenceRef: hazard.evidenceRef,
    });
  } else {
    hazard = {
      hazardId: `haz-${crypto.randomUUID().slice(0, 8)}`,
      correlationKey,
      hazardCategory: obs.hazardCategory,
      severity: desc.severity,
      status: isSimulated ? "candidate" : "pending_operator_review",
      title: desc.headline,
      summary: desc.summary,
      recommendedAction: desc.recommendedAction,
      zoneId: matchedSeg.zoneId,
      segmentId: matchedSeg.id,
      segmentName: matchedSeg.name,
      direction: matchedSeg.direction,
      lat,
      lng,
      cameraIds: [obs.cameraId],
      observationIds: [obs.observationId],
      observationCount: 1,
      confidence: obs.confidence,
      freshness: obs.freshness,
      evidenceRef: obs.evidenceRef,
      sourceType,
      simulationRunId: runId,
      isSimulated,
      firstObservedAt: obs.observedAt,
      lastObservedAt: obs.observedAt,
      updatedAt: nowIso,
      expiresAt: new Date(Date.now() + WARNING_TTL_MS).toISOString(),
    };
    await emitTrace({
      simulationRunId: runId,
      stage: "candidate_hazard_created",
      status: "completed",
      title: "Candidate hazard created",
      explanation: `Created ${hazard.hazardId} on ${matchedSeg.name} (${matchedSeg.direction}).`,
      sourceType,
      cameraId: obs.cameraId,
      segmentId: matchedSeg.id,
      hazardId: hazard.hazardId,
      evidenceRef: hazard.evidenceRef,
    });
  }

  await saveHazardIncident(hazard);

  // Stage 5: Real-world human approval gate vs verified simulation auto-approval
  if (!isSimulated) {
    hazard.status = "pending_operator_review";
    await saveHazardIncident(hazard);
    await emitTrace({
      simulationRunId: null,
      stage: "approval_policy_applied",
      status: "pending",
      title: "Awaiting operator approval",
      explanation:
        "Real-world hazard warnings require authenticated human operator approval before dispatch.",
      sourceType,
      cameraId: obs.cameraId,
      segmentId: matchedSeg.id,
      hazardId: hazard.hazardId,
    });
    publishDelivery(["admin:global"], {
      type: "hazard_updated",
      simulationRunId: null,
      sessionId: null,
      isSimulated: false,
      payload: hazard,
    });
    return {
      accepted: true,
      deduplicated: false,
      observation: obs,
      hazard,
      publishedWarnings: [],
    };
  }

  // Verified simulation auto-approval
  await emitTrace({
    simulationRunId: runId,
    stage: "approval_policy_applied",
    status: "completed",
    title: "Simulation auto-approval applied",
    explanation: `Verified simulation run (${runId}) allows synthetic auto-dispatch. Real-world warnings stay behind human approval.`,
    sourceType: "simulated",
    segmentId: matchedSeg.id,
    hazardId: hazard.hazardId,
  });

  const publishedWarnings = await dispatchHazardToRelevantRoutes(hazard, desc.driverMessage);
  publishDelivery(["admin:global", ...(runId ? [`run:${runId}`] : [])], {
    type: "hazard_updated",
    simulationRunId: runId,
    sessionId: null,
    isSimulated: true,
    payload: hazard,
  });

  return {
    accepted: true,
    deduplicated: false,
    observation: obs,
    hazard,
    publishedWarnings,
  };
}

/**
 * Evaluates route relevance across active driver sessions, persists warning BEFORE delivery,
 * attempts SSE delivery with idempotency, and records outcome in the trace timeline.
 */
export async function dispatchHazardToRelevantRoutes(
  hazard: HazardCandidateRecord,
  customDriverMessage?: string
): Promise<DriverRouteWarning[]> {
  const state = getOperationsState();
  const activeSessions = Array.from(state.sessions.values()).filter(
    (s) => s.status === "active"
  );
  const runId = hazard.simulationRunId;
  const sourceType = hazard.sourceType;
  const desc = describeCategory(hazard.hazardCategory, hazard.segmentName, hazard.confidence);
  const message = customDriverMessage ?? desc.driverMessage;

  if (activeSessions.length === 0) {
    await emitTrace({
      simulationRunId: runId,
      stage: "route_relevance_evaluated",
      status: "skipped",
      title: "Route relevance checked (no active drivers)",
      explanation: "No active driver route sessions matched right now.",
      sourceType,
      segmentId: hazard.segmentId,
      hazardId: hazard.hazardId,
      reason: "Zero active driver sessions.",
    });
    return [];
  }

  const published: DriverRouteWarning[] = [];
  const rejectedReasons: string[] = [];

  for (const session of activeSessions) {
    const evalRes = evaluateRouteRelevance(hazard, session);
    if (!evalRes.eligible) {
      rejectedReasons.push(evalRes.explanation);
      continue;
    }

    const dedupKey = `${hazard.hazardId}:${session.sessionId}`;
    if (state.warningDedupKeys.has(dedupKey)) {
      const existingWarning = Array.from(state.warnings.values()).find(
        (w) => w.hazardId === hazard.hazardId && w.sessionId === session.sessionId
      );
      if (existingWarning) {
        existingWarning.distanceAheadMeters = evalRes.distanceAheadMeters;
        existingWarning.etaSeconds = evalRes.etaSeconds;
        existingWarning.routeRelevance = evalRes.status;
        existingWarning.freshness = hazard.freshness;
        existingWarning.confidence = hazard.confidence;
        existingWarning.expiresAt = hazard.expiresAt;
        existingWarning.relevanceExplanation = evalRes.explanation;
        await saveDriverWarning(existingWarning);
      }
      continue;
    }

    const warningId = `warn-${crypto.randomUUID().slice(0, 8)}`;
    const nowIso = new Date().toISOString();
    const warning: DriverRouteWarning = {
      warningId,
      hazardId: hazard.hazardId,
      sessionId: session.sessionId,
      highwayCode: "NH-XX",
      hazardCategory: hazard.hazardCategory,
      severity: hazard.severity === "info" ? "advisory" : hazard.severity,
      headline: hazard.title,
      message,
      recommendedAction: hazard.recommendedAction,
      segmentId: hazard.segmentId,
      segmentName: hazard.segmentName,
      direction: hazard.direction,
      lat: hazard.lat,
      lng: hazard.lng,
      routeRelevance: evalRes.status,
      distanceAheadMeters: evalRes.distanceAheadMeters,
      etaSeconds: evalRes.etaSeconds,
      confidence: hazard.confidence,
      freshness: hazard.freshness,
      sourceType: hazard.sourceType,
      evidenceRef: hazard.evidenceRef,
      status: "published",
      approvalMode: hazard.isSimulated ? "simulation_auto_dispatch" : "operator_approved",
      deliveryStatus: "created",
      deliveryAttempts: 0,
      deliveryError: null,
      observedAt: hazard.lastObservedAt,
      createdAt: nowIso,
      deliveredAt: null,
      acknowledgedAt: null,
      expiresAt: hazard.expiresAt,
      simulationRunId: runId,
      isSimulated: hazard.isSimulated,
      relevanceExplanation: evalRes.explanation,
    };

    // 1. PERSIST BEFORE DELIVERY (mandatory reliability rule)
    await saveDriverWarning(warning);
    state.warningDedupKeys.add(dedupKey);
    hazard.status = "published";
    await saveHazardIncident(hazard);

    await emitTrace({
      simulationRunId: runId,
      stage: "route_relevance_evaluated",
      status: "completed",
      title: "Driver route relevance confirmed",
      explanation: evalRes.explanation,
      sourceType,
      segmentId: hazard.segmentId,
      hazardId: hazard.hazardId,
      warningId: warning.warningId,
    });

    await emitTrace({
      simulationRunId: runId,
      stage: "warning_persisted",
      status: "completed",
      title: "Warning persisted",
      explanation: `Warning ${warning.warningId} persisted prior to notification delivery (${warning.approvalMode}).`,
      sourceType,
      segmentId: hazard.segmentId,
      hazardId: hazard.hazardId,
      warningId: warning.warningId,
      evidenceRef: warning.evidenceRef,
    });

    // 2. ATTEMPT DELIVERY via deployment-safe SSE adapter
    warning.deliveryAttempts += 1;
    const channels = [`driver:${session.sessionId}`, "admin:global"];
    if (runId) channels.push(`run:${runId}`);
    const deliveryResult = publishDelivery(channels, {
      type: "warning_published",
      simulationRunId: runId,
      sessionId: session.sessionId,
      isSimulated: warning.isSimulated,
      payload: warning,
    });

    warning.deliveryStatus = deliveryResult.subscriberCount > 0 ? "sent" : "queued";
    warning.deliveredAt = deliveryResult.subscriberCount > 0 ? new Date().toISOString() : null;
    await saveDriverWarning(warning);
    await saveDeliveryAttempt({
      id: `dlv-${crypto.randomUUID().slice(0, 8)}`,
      warningId: warning.warningId,
      sessionId: session.sessionId,
      simulationRunId: runId,
      transport: deliveryResult.subscriberCount > 0 ? "sse" : "polling",
      status: warning.deliveryStatus,
      attemptCount: warning.deliveryAttempts,
      idempotencyKey: `dlv:${warning.warningId}:${session.sessionId}`,
    });

    await emitTrace({
      simulationRunId: runId,
      stage: "notification_attempted",
      status: "completed",
      title:
        deliveryResult.subscriberCount > 0
          ? "Driver notification sent (SSE)"
          : "Warning queued for driver polling",
      explanation:
        deliveryResult.subscriberCount > 0
          ? `Delivered ${warning.warningId} to ${deliveryResult.subscriberCount} live subscriber(s).`
          : `No live SSE subscriber connected; warning ${warning.warningId} persisted and ready for bounded polling.`,
      sourceType,
      segmentId: hazard.segmentId,
      hazardId: hazard.hazardId,
      warningId: warning.warningId,
    });

    published.push(warning);
  }

  if (published.length === 0 && rejectedReasons.length > 0) {
    hazard.rejectionReason = rejectedReasons[0];
    await saveHazardIncident(hazard);
    await emitTrace({
      simulationRunId: runId,
      stage: "route_relevance_evaluated",
      status: "skipped",
      title: "Filtered out (not route-relevant)",
      explanation: rejectedReasons[0],
      sourceType,
      segmentId: hazard.segmentId,
      hazardId: hazard.hazardId,
      reason: rejectedReasons[0],
    });
  }

  return published;
}

export async function refreshSessionWarnings(sessionId: string): Promise<void> {
  const state = getOperationsState();
  const session = state.sessions.get(sessionId);
  if (!session || session.status !== "active") return;

  for (const w of state.warnings.values()) {
    if (w.sessionId !== sessionId || w.status !== "published") continue;
    const haz = state.hazards.get(w.hazardId);
    if (!haz) continue;
    const evalRes = evaluateRouteRelevance(haz, session);
    w.distanceAheadMeters = evalRes.distanceAheadMeters;
    w.etaSeconds = evalRes.etaSeconds;
    w.routeRelevance = evalRes.status;
    w.relevanceExplanation = evalRes.explanation;
    if (evalRes.status === "behind_driver") {
      w.status = "expired";
      // Keep original deliveryState if it was acknowledged so operators/drivers see it clearly
      if (w.deliveryStatus !== "acknowledged") {
        w.deliveryStatus = "expired";
      }
      await saveDriverWarning(w);
      publishDelivery(
        [
          `driver:${sessionId}`,
          "admin:global",
          ...(w.simulationRunId ? [`run:${w.simulationRunId}`] : []),
        ],
        {
          type: "warning_resolved",
          simulationRunId: w.simulationRunId,
          sessionId,
          isSimulated: w.isSimulated,
          payload: w,
        }
      );
    }
  }
}

export async function reviewHazardDecision(params: {
  hazardId: string;
  decision: "approve" | "dismiss" | "resolve";
  actor: string;
  operatorNote?: string;
}): Promise<{ hazard: HazardCandidateRecord; publishedWarnings: DriverRouteWarning[] } | null> {
  const state = getOperationsState();
  const hazard = state.hazards.get(params.hazardId);
  if (!hazard) return null;

  const nowIso = new Date().toISOString();
  hazard.approvedBy = params.actor;
  hazard.approvedAt = nowIso;
  hazard.operatorNote = params.operatorNote ?? hazard.operatorNote;
  hazard.updatedAt = nowIso;

  let publishedWarnings: DriverRouteWarning[] = [];

  if (params.decision === "approve") {
    hazard.status = "approved";
    await saveHazardIncident(hazard);
    publishedWarnings = await dispatchHazardToRelevantRoutes(hazard);
    await emitTrace({
      simulationRunId: hazard.simulationRunId,
      stage: "approval_policy_applied",
      status: "completed",
      title: `Approved by ${params.actor}`,
      explanation: `Operator approved ${hazard.hazardId}; ${publishedWarnings.length} route-relevant warning(s) processed.`,
      sourceType: hazard.sourceType,
      segmentId: hazard.segmentId,
      hazardId: hazard.hazardId,
    });
  } else if (params.decision === "dismiss") {
    hazard.status = "dismissed";
    hazard.rejectionReason = params.operatorNote ?? "Dismissed by operator";
    await saveHazardIncident(hazard);
    expireWarningsForHazard(hazard.hazardId);
  } else if (params.decision === "resolve") {
    hazard.status = "resolved";
    await saveHazardIncident(hazard);
    expireWarningsForHazard(hazard.hazardId);
    await emitTrace({
      simulationRunId: hazard.simulationRunId,
      stage: "hazard_resolved_or_expired",
      status: "completed",
      title: "Hazard resolved",
      explanation: `Resolved by ${params.actor}. Active driver warnings cleared.`,
      sourceType: hazard.sourceType,
      segmentId: hazard.segmentId,
      hazardId: hazard.hazardId,
    });
  }

  publishDelivery(
    ["admin:global", ...(hazard.simulationRunId ? [`run:${hazard.simulationRunId}`] : [])],
    {
      type: "hazard_updated",
      simulationRunId: hazard.simulationRunId,
      sessionId: null,
      isSimulated: hazard.isSimulated,
      payload: hazard,
    }
  );
  return { hazard, publishedWarnings };
}

function expireWarningsForHazard(hazardId: string): void {
  const state = getOperationsState();
  for (const w of state.warnings.values()) {
    if (w.hazardId === hazardId && w.status === "published") {
      w.status = "expired";
      w.deliveryStatus = "expired";
      publishDelivery(
        [
          `driver:${w.sessionId}`,
          "admin:global",
          ...(w.simulationRunId ? [`run:${w.simulationRunId}`] : []),
        ],
        {
          type: "warning_resolved",
          simulationRunId: w.simulationRunId,
          sessionId: w.sessionId,
          isSimulated: w.isSimulated,
          payload: w,
        }
      );
    }
  }
}

export async function acknowledgeWarning(warningId: string): Promise<DriverRouteWarning | null> {
  const state = getOperationsState();
  const w = state.warnings.get(warningId);
  if (!w) return null;
  if (!w.acknowledgedAt) {
    w.acknowledgedAt = new Date().toISOString();
    w.deliveryStatus = "acknowledged";
    await saveDriverWarning(w);
    await saveDeliveryAttempt({
      id: `dlv-ack-${crypto.randomUUID().slice(0, 6)}`,
      warningId: w.warningId,
      sessionId: w.sessionId,
      simulationRunId: w.simulationRunId,
      transport: "sse",
      status: "acknowledged",
      attemptCount: w.deliveryAttempts || 1,
      idempotencyKey: `dlv:${w.warningId}:${w.sessionId}`,
      acknowledgedAt: w.acknowledgedAt,
    });
    await emitTrace({
      simulationRunId: w.simulationRunId,
      stage: "driver_ui_updated",
      status: "completed",
      title: "Driver UI displayed & acknowledged",
      explanation: `Driver session ${w.sessionId} acknowledged warning ${w.warningId}.`,
      sourceType: w.sourceType,
      segmentId: w.segmentId,
      hazardId: w.hazardId,
      warningId: w.warningId,
    });
  }
  return w;
}
