import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  evaluateRouteRelevance,
  matchPointToDirectedSegment,
  matchRouteToDirectedSegments,
  validateSimulationScenario,
} from "../route-matching";
import { SIMULATION_SCENARIOS } from "../scenarios";
import {
  withOppositeCarriagewaySegments,
  withOppositeDemoCameras,
} from "../topology";
import {
  pauseSimulation,
  resetSimulation,
  resumeSimulation,
  startSimulation,
  stopSimulation,
} from "../simulation-service";
import { processCameraObservation } from "../hazard-engine";
import {
  getOperationsState,
  listHazards,
  listTraceForRun,
  listWarnings,
} from "../operations-store";
import type { DriverRouteSession, HazardCandidateRecord } from "../types";

const segments = withOppositeCarriagewaySegments();
const cameras = withOppositeDemoCameras();

function makeSouthboundSession(): DriverRouteSession {
  const routePath = [
    { lat: 27.99, lng: 77.55 },
    { lat: 27.96, lng: 77.572 },
    { lat: 27.92, lng: 77.602 },
    { lat: 27.87, lng: 77.64 },
    { lat: 27.82, lng: 77.68 },
    { lat: 27.74, lng: 77.74 },
  ];
  const matched = matchRouteToDirectedSegments(routePath, segments);
  return {
    sessionId: "test-sess-sb",
    label: "Test Southbound",
    mode: "simulation",
    simulationRunId: "run-test",
    status: "active",
    originLabel: "KM 10",
    origin: routePath[0],
    destinationLabel: "KM 46",
    destination: routePath[routePath.length - 1],
    routeProvider: "nh-xx-corridor-graph",
    routePath,
    distanceMeters: 33000,
    durationSeconds: 1800,
    currentPosition: { lat: 27.96, lng: 77.572 }, // at KM 16 (seg-a2)
    currentHeadingDeg: 145,
    currentSegmentId: "seg-a2",
    currentDirection: "Southbound",
    routeMatchStatus: matched.status,
    matchedSegments: matched.matches,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    endedAt: null,
  };
}

function makeHazard(overrides: Partial<HazardCandidateRecord> = {}): HazardCandidateRecord {
  const now = new Date().toISOString();
  return {
    hazardId: "haz-test-1",
    correlationKey: "corr-1",
    hazardCategory: "fog_advisory",
    severity: "warning",
    status: "candidate",
    title: "Fog indicator",
    summary: "Test",
    recommendedAction: "Slow down",
    zoneId: "zone-b",
    segmentId: "seg-b1",
    segmentName: "Segment B1",
    direction: "Southbound",
    lat: 27.898,
    lng: 77.619,
    cameraIds: ["cam-4"],
    observationIds: ["obs-1"],
    observationCount: 1,
    confidence: 0.9,
    freshness: "fresh",
    evidenceRef: "sim://test",
    sourceType: "simulated",
    simulationRunId: "run-test",
    isSimulated: true,
    firstObservedAt: now,
    lastObservedAt: now,
    updatedAt: now,
    expiresAt: new Date(Date.now() + 300_000).toISOString(),
    ...overrides,
  };
}

describe("AHEAD Route Matching & Direction Engine", () => {
  it("validates every built-in scenario manifest against NH-XX topology", () => {
    for (const sc of SIMULATION_SCENARIOS) {
      const res = validateSimulationScenario(sc, segments, cameras);
      assert.equal(res.valid, true, `Scenario ${sc.scenarioId} invalid: ${res.errors.join(", ")}`);
    }
  });

  it("matches a Southbound route strictly to Southbound segments (excludes Northbound)", () => {
    const sess = makeSouthboundSession();
    assert.equal(sess.routeMatchStatus, "matched");
    assert.ok(sess.matchedSegments.length >= 4);
    for (const m of sess.matchedSegments) {
      assert.equal(m.direction, "Southbound");
    }
  });

  it("rejects opposite carriageway hazard as wrong_direction", () => {
    const sess = makeSouthboundSession();
    const oppHazard = makeHazard({
      segmentId: "seg-b1-nb",
      direction: "Northbound",
      lng: 77.619 + 0.0018,
    });
    const res = evaluateRouteRelevance(oppHazard, sess);
    assert.equal(res.eligible, false);
    assert.equal(res.status, "wrong_direction");
  });

  it("rejects declared direction mismatch at point matching", () => {
    const match = matchPointToDirectedSegment({
      lat: 27.898,
      lng: 77.619,
      declaredSegmentId: "seg-b1",
      declaredDirection: "Northbound",
      segments,
    });
    assert.equal(match.status, "wrong_direction");
  });

  it("accepts a fresh hazard ahead on the same carriageway with calculated distance", () => {
    const sess = makeSouthboundSession();
    const haz = makeHazard();
    const res = evaluateRouteRelevance(haz, sess);
    assert.equal(res.eligible, true);
    assert.equal(res.status, "ahead_on_route");
    assert.ok((res.distanceAheadMeters ?? 0) > 1000);
  });

  it("rejects a hazard behind the driver", () => {
    const sess = makeSouthboundSession();
    sess.currentPosition = { lat: 27.78, lng: 77.71 }; // already at seg-c2
    const haz = makeHazard({ segmentId: "seg-a1", lat: 27.99, lng: 77.55 });
    const res = evaluateRouteRelevance(haz, sess);
    assert.equal(res.eligible, false);
    assert.equal(res.status, "behind_driver");
  });

  it("rejects stale observations and low-confidence hazards", () => {
    const sess = makeSouthboundSession();
    const staleRes = evaluateRouteRelevance(makeHazard({ freshness: "stale" }), sess);
    assert.equal(staleRes.eligible, false);
    assert.equal(staleRes.status, "stale_observation");

    const lowConfRes = evaluateRouteRelevance(makeHazard({ confidence: 0.3 }), sess);
    assert.equal(lowConfRes.eligible, false);
    assert.equal(lowConfRes.status, "low_confidence");
  });
});

describe("AHEAD Hazard Correlation, Approval Gate & Simulation Lifecycle", () => {
  it("keeps real-world observations behind pending_operator_review (never auto-dispatches)", async () => {
    const state = getOperationsState();
    state.sessions.clear();
    state.hazards.clear();
    state.warnings.clear();
    state.observations.clear();
    state.processedStepKeys.clear();
    state.warningDedupKeys.clear();

    const sess = makeSouthboundSession();
    sess.mode = "live";
    sess.simulationRunId = null;
    state.sessions.set(sess.sessionId, sess);

    const res = await processCameraObservation({
      cameraId: "cam-4",
      segmentId: "seg-b1",
      direction: "Southbound",
      observedAt: new Date().toISOString(),
      sourceType: "uploaded_dev_clip",
      hazardCategory: "fog_advisory",
      fogIndicator: "dense_fog",
      imageQuality: "degraded",
      relativeMovement: "slowing",
      vehicleDensity: "moderate",
      score: 0.85,
      confidence: 0.9,
      verifiedSimulationRunId: null,
    });

    assert.equal(res.hazard?.status, "pending_operator_review");
    assert.equal(res.publishedWarnings.length, 0);
  });

  it("correlates repeated simulation observations without duplicate warnings and supports pause/resume/stop/reset", async () => {
    const start1 = await startSimulation({
      scenarioId: "fog_ahead",
      createdBy: "QA",
      idempotencyKey: "qa-idem-1",
    });
    const runId = start1.run.simulationRunId;
    assert.equal(start1.run.status, "running");

    // Idempotent duplicate start returns same run ID
    const startDup = await startSimulation({
      scenarioId: "fog_ahead",
      createdBy: "QA",
      idempotencyKey: "qa-idem-1",
    });
    assert.equal(startDup.run.simulationRunId, runId);

    // Emit two fog observations on seg-b1 -> correlates into ONE hazard and ONE warning
    const nowIso = new Date().toISOString();
    await processCameraObservation({
      stepKey: "t-fog-1",
      cameraId: "cam-4",
      segmentId: "seg-b1",
      direction: "Southbound",
      observedAt: nowIso,
      sourceType: "simulated",
      hazardCategory: "fog_advisory",
      fogIndicator: "dense_fog",
      imageQuality: "degraded",
      relativeMovement: "slowing",
      vehicleDensity: "moderate",
      score: 0.78,
      confidence: 0.88,
      verifiedSimulationRunId: runId,
    });
    await processCameraObservation({
      stepKey: "t-fog-2",
      cameraId: "cam-4",
      segmentId: "seg-b1",
      direction: "Southbound",
      observedAt: nowIso,
      sourceType: "simulated",
      hazardCategory: "fog_advisory",
      fogIndicator: "dense_fog",
      imageQuality: "degraded",
      relativeMovement: "slowing",
      vehicleDensity: "high",
      score: 0.85,
      confidence: 0.91,
      verifiedSimulationRunId: runId,
    });

    const hazards = listHazards(runId);
    assert.equal(hazards.length, 1);
    assert.equal(hazards[0].observationCount, 2);
    assert.equal(listWarnings({ runId }).length, 1);
    assert.ok(listTraceForRun(runId).length >= 5);

    const paused = await pauseSimulation(runId);
    assert.equal(paused?.status, "paused");
    const resumed = await resumeSimulation(runId);
    assert.equal(resumed?.status, "running");
    const stopped = await stopSimulation(runId);
    assert.equal(stopped?.status, "stopped");
    const reset = await resetSimulation({ runId, createdBy: "QA" });
    assert.notEqual(reset.run.simulationRunId, runId);
    assert.equal(reset.run.status, "running");
    await stopSimulation(reset.run.simulationRunId);
  });
});
