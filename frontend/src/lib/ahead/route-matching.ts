import type {
  Camera,
  DriverRouteSession,
  GeoCoord,
  HazardCandidateRecord,
  ObservationFreshness,
  RoadSegment,
  RouteMatchStatus,
  RouteRelevanceStatus,
  RouteSegmentMatch,
  SimulationScenario,
} from "@/lib/ahead/types";

const EARTH_RADIUS_M = 6_371_000;

export const FRESHNESS_THRESHOLDS = {
  freshSeconds: 120,
  delayedSeconds: 300,
};

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

function toDeg(rad: number): number {
  return (rad * 180) / Math.PI;
}

export function isValidCoord(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

export function haversineMeters(a: GeoCoord, b: GeoCoord): number {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export function computeBearingDeg(a: GeoCoord, b: GeoCoord): number {
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const dLng = toRad(b.lng - a.lng);
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

export function angularDiffDeg(a: number, b: number): number {
  return Math.abs(((a - b) % 360 + 540) % 360 - 180);
}

export function normalizeDir(direction: string | null | undefined): string {
  return (direction ?? "").trim().toLowerCase();
}

export function classifyFreshness(
  observedAtIso: string | null | undefined,
  nowMs = Date.now()
): ObservationFreshness {
  if (!observedAtIso) return "unknown";
  const ts = new Date(observedAtIso).getTime();
  if (!Number.isFinite(ts)) return "unknown";
  const ageSec = (nowMs - ts) / 1000;
  if (ageSec < -120) return "unknown";
  if (ageSec <= FRESHNESS_THRESHOLDS.freshSeconds) return "fresh";
  if (ageSec <= FRESHNESS_THRESHOLDS.delayedSeconds) return "delayed";
  return "stale";
}

export function projectOntoSegment(
  point: GeoCoord,
  start: GeoCoord,
  end: GeoCoord
): { closest: GeoCoord; t: number; distanceMeters: number } {
  const cosLat = Math.cos(toRad((start.lat + end.lat) / 2));
  const ax = start.lng * cosLat;
  const ay = start.lat;
  const bx = end.lng * cosLat;
  const by = end.lat;
  const px = point.lng * cosLat;
  const py = point.lat;
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;

  if (lenSq < 1e-12) {
    return {
      closest: start,
      t: 0,
      distanceMeters: haversineMeters(point, start),
    };
  }

  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  const closest: GeoCoord = {
    lat: start.lat + (end.lat - start.lat) * t,
    lng: start.lng + (end.lng - start.lng) * t,
  };
  return {
    closest,
    t,
    distanceMeters: haversineMeters(point, closest),
  };
}

export function polylineLengthMeters(path: GeoCoord[]): number {
  let total = 0;
  for (let i = 1; i < path.length; i += 1) {
    total += haversineMeters(path[i - 1], path[i]);
  }
  return total;
}

export function distanceAlongPolyline(
  path: GeoCoord[],
  target: GeoCoord
): { alongMeters: number; crossTrackMeters: number } {
  if (path.length < 2) {
    return {
      alongMeters: 0,
      crossTrackMeters: path[0] ? haversineMeters(path[0], target) : Infinity,
    };
  }

  let bestDist = Infinity;
  let bestAlong = 0;
  let cumulative = 0;
  for (let i = 1; i < path.length; i += 1) {
    const a = path[i - 1];
    const b = path[i];
    const segLen = haversineMeters(a, b);
    const proj = projectOntoSegment(target, a, b);
    if (proj.distanceMeters < bestDist) {
      bestDist = proj.distanceMeters;
      bestAlong = cumulative + proj.t * segLen;
    }
    cumulative += segLen;
  }

  return { alongMeters: bestAlong, crossTrackMeters: bestDist };
}

export function getSegmentBearingDeg(seg: RoadSegment): number {
  if (seg.coordinates.length < 2) return 0;
  const first = seg.coordinates[0];
  const last = seg.coordinates[seg.coordinates.length - 1];
  return computeBearingDeg(
    { lat: first[0], lng: first[1] },
    { lat: last[0], lng: last[1] }
  );
}

export interface PointMatchResult {
  status: RouteMatchStatus;
  segmentId: string | null;
  segmentName: string | null;
  direction: string | null;
  confidence: number;
  distanceMeters: number | null;
  bearingDiffDeg: number | null;
  reason: string;
}

/**
 * Matches a coordinate + optional declared segment/direction/heading against directed road segments.
 * Strictly separates opposite carriageways and refuses to guess on ambiguous matches.
 */
export function matchPointToDirectedSegment(params: {
  lat: number;
  lng: number;
  declaredSegmentId?: string;
  declaredDirection?: string;
  headingDeg?: number;
  segments: RoadSegment[];
  maxDistanceMeters?: number;
}): PointMatchResult {
  const { lat, lng, declaredSegmentId, declaredDirection, headingDeg, segments } = params;
  const maxDist = params.maxDistanceMeters ?? 650;

  if (!isValidCoord(lat, lng)) {
    return {
      status: "invalid_geometry",
      segmentId: null,
      segmentName: null,
      direction: null,
      confidence: 0,
      distanceMeters: null,
      bearingDiffDeg: null,
      reason: "Invalid WGS84 coordinates.",
    };
  }

  const point: GeoCoord = { lat, lng };

  if (declaredSegmentId) {
    const seg = segments.find((s) => s.id === declaredSegmentId);
    if (!seg) {
      return {
        status: "unmatched",
        segmentId: null,
        segmentName: null,
        direction: null,
        confidence: 0,
        distanceMeters: null,
        bearingDiffDeg: null,
        reason: `Declared segment "${declaredSegmentId}" does not exist in road_segments.`,
      };
    }

    if (declaredDirection && normalizeDir(declaredDirection) !== normalizeDir(seg.direction)) {
      return {
        status: "wrong_direction",
        segmentId: seg.id,
        segmentName: seg.name,
        direction: seg.direction,
        confidence: 0,
        distanceMeters: null,
        bearingDiffDeg: null,
        reason: `Declared direction "${declaredDirection}" conflicts with ${seg.direction} carriageway.`,
      };
    }

    const segPath: GeoCoord[] = seg.coordinates.map(([la, ln]) => ({ lat: la, lng: ln }));
    const proj = distanceAlongPolyline(segPath, point);
    const bDiff =
      typeof headingDeg === "number"
        ? angularDiffDeg(headingDeg, getSegmentBearingDeg(seg))
        : null;

    if (bDiff !== null && bDiff > 100) {
      return {
        status: "wrong_direction",
        segmentId: seg.id,
        segmentName: seg.name,
        direction: seg.direction,
        confidence: 0.1,
        distanceMeters: Math.round(proj.crossTrackMeters),
        bearingDiffDeg: Math.round(bDiff),
        reason: `Heading differs from ${seg.direction} carriageway by ${Math.round(bDiff)}°.`,
      };
    }

    if (proj.crossTrackMeters > maxDist) {
      return {
        status: "unmatched",
        segmentId: seg.id,
        segmentName: seg.name,
        direction: seg.direction,
        confidence: 0.15,
        distanceMeters: Math.round(proj.crossTrackMeters),
        bearingDiffDeg: bDiff !== null ? Math.round(bDiff) : null,
        reason: `Point is ${Math.round(proj.crossTrackMeters)} m from segment ${seg.id} (limit ${maxDist} m).`,
      };
    }

    const distScore = Math.max(0.55, 1 - proj.crossTrackMeters / (maxDist * 1.4));
    const dirScore = bDiff !== null ? Math.max(0.55, 1 - bDiff / 180) : 0.95;
    return {
      status: "matched",
      segmentId: seg.id,
      segmentName: seg.name,
      direction: seg.direction,
      confidence: Number(Math.min(0.99, distScore * 0.6 + dirScore * 0.4).toFixed(2)),
      distanceMeters: Math.round(proj.crossTrackMeters),
      bearingDiffDeg: bDiff !== null ? Math.round(bDiff) : null,
      reason: `Matched ${seg.name} (${seg.direction}) within ${Math.round(proj.crossTrackMeters)} m.`,
    };
  }

  const candidates = segments
    .map((seg) => {
      const segPath: GeoCoord[] = seg.coordinates.map(([la, ln]) => ({ lat: la, lng: ln }));
      const proj = distanceAlongPolyline(segPath, point);
      const bDiff =
        typeof headingDeg === "number"
          ? angularDiffDeg(headingDeg, getSegmentBearingDeg(seg))
          : null;
      return { seg, dist: proj.crossTrackMeters, bDiff };
    })
    .filter((c) => c.dist <= maxDist)
    .sort((a, b) => a.dist - b.dist);

  if (candidates.length === 0) {
    return {
      status: "unmatched",
      segmentId: null,
      segmentName: null,
      direction: null,
      confidence: 0,
      distanceMeters: null,
      bearingDiffDeg: null,
      reason: `No road segment within ${maxDist} m.`,
    };
  }

  const filtered = candidates.filter((c) => {
    if (declaredDirection && normalizeDir(c.seg.direction) !== normalizeDir(declaredDirection)) {
      return false;
    }
    if (c.bDiff !== null && c.bDiff > 100) return false;
    return true;
  });

  if (filtered.length === 0) {
    return {
      status: "wrong_direction",
      segmentId: candidates[0].seg.id,
      segmentName: candidates[0].seg.name,
      direction: candidates[0].seg.direction,
      confidence: 0.1,
      distanceMeters: Math.round(candidates[0].dist),
      bearingDiffDeg: candidates[0].bDiff !== null ? Math.round(candidates[0].bDiff) : null,
      reason: `Closest segment runs opposite (${candidates[0].seg.direction}) to travel direction.`,
    };
  }

  const best = filtered[0];
  const second = filtered[1];
  if (second && Math.abs(second.dist - best.dist) < 10 && second.seg.id !== best.seg.id) {
    return {
      status: "ambiguous",
      segmentId: null,
      segmentName: null,
      direction: null,
      confidence: 0.4,
      distanceMeters: Math.round(best.dist),
      bearingDiffDeg: best.bDiff !== null ? Math.round(best.bDiff) : null,
      reason: `Ambiguous match between ${best.seg.id} and ${second.seg.id}; refusing to guess.`,
    };
  }

  return {
    status: "matched",
    segmentId: best.seg.id,
    segmentName: best.seg.name,
    direction: best.seg.direction,
    confidence: Number(Math.max(0.55, 1 - best.dist / (maxDist * 1.5)).toFixed(2)),
    distanceMeters: Math.round(best.dist),
    bearingDiffDeg: best.bDiff !== null ? Math.round(best.bDiff) : null,
    reason: `Matched ${best.seg.name} (${best.seg.direction}) within ${Math.round(best.dist)} m.`,
  };
}

/**
 * Maps a route polyline to ordered directed road segments.
 * Excludes opposite carriageways where endAlong <= startAlong.
 */
export function matchRouteToDirectedSegments(
  routePath: GeoCoord[],
  segments: RoadSegment[],
  maxCrossTrackMeters = 350
): { status: "matched" | "partial" | "unmatched"; matches: RouteSegmentMatch[] } {
  if (routePath.length < 2) {
    return { status: "unmatched", matches: [] };
  }
  const totalLen = polylineLengthMeters(routePath);
  const matched: RouteSegmentMatch[] = [];

  for (const seg of segments) {
    if (seg.coordinates.length < 2) continue;
    const startPt: GeoCoord = { lat: seg.coordinates[0][0], lng: seg.coordinates[0][1] };
    const endPt: GeoCoord = {
      lat: seg.coordinates[seg.coordinates.length - 1][0],
      lng: seg.coordinates[seg.coordinates.length - 1][1],
    };
    const midPt: GeoCoord = {
      lat: (startPt.lat + endPt.lat) / 2,
      lng: (startPt.lng + endPt.lng) / 2,
    };

    const sProj = distanceAlongPolyline(routePath, startPt);
    const mProj = distanceAlongPolyline(routePath, midPt);
    const eProj = distanceAlongPolyline(routePath, endPt);
    const avgCross = (sProj.crossTrackMeters + mProj.crossTrackMeters + eProj.crossTrackMeters) / 3;

    if (mProj.crossTrackMeters > maxCrossTrackMeters && avgCross > maxCrossTrackMeters) {
      continue;
    }

    // Strict forward direction check (opposite carriageway moves backwards along route)
    if (eProj.alongMeters <= sProj.alongMeters + 100) {
      continue;
    }

    matched.push({
      segmentId: seg.id,
      segmentName: seg.name,
      direction: seg.direction,
      orderIndex: 0,
      startDistanceM: Math.round(sProj.alongMeters),
      endDistanceM: Math.round(eProj.alongMeters),
      matchConfidence: Number(Math.max(0.55, Math.min(0.99, 1 - mProj.crossTrackMeters / 500)).toFixed(2)),
      bearingDeg: Math.round(getSegmentBearingDeg(seg)),
    });
  }

  matched.sort((a, b) => a.startDistanceM - b.startDistanceM);
  const finalMatches = matched.map((m, idx) => ({ ...m, orderIndex: idx }));
  if (finalMatches.length === 0) return { status: "unmatched", matches: [] };

  const span =
    finalMatches[finalMatches.length - 1].endDistanceM - finalMatches[0].startDistanceM;
  return {
    status: span >= totalLen * 0.45 ? "matched" : "partial",
    matches: finalMatches,
  };
}

export interface RouteRelevanceEvaluation {
  eligible: boolean;
  status: RouteRelevanceStatus;
  distanceAheadMeters: number | null;
  etaSeconds: number | null;
  explanation: string;
}

/**
 * Evaluates all 7 required relevance gates before issuing a route-specific warning:
 * 1. Valid active route
 * 2. Valid simulation/live boundary
 * 3. Freshness threshold
 * 4. Confidence threshold
 * 5. Matching directed segment
 * 6. Ahead of driver along route geometry
 * 7. Eligible hazard state
 */
export function evaluateRouteRelevance(
  hazard: HazardCandidateRecord,
  session: DriverRouteSession
): RouteRelevanceEvaluation {
  if (session.status !== "active" || session.routePath.length < 2) {
    return {
      eligible: false,
      status: "not_on_route",
      distanceAheadMeters: null,
      etaSeconds: null,
      explanation: "Driver does not have an active navigation route.",
    };
  }

  // Strict simulation isolation: synthetic hazards never reach live drivers
  if (hazard.isSimulated && session.mode !== "simulation") {
    return {
      eligible: false,
      status: "not_on_route",
      distanceAheadMeters: null,
      etaSeconds: null,
      explanation: "Simulated hazard isolated from live driver sessions.",
    };
  }
  if (
    hazard.isSimulated &&
    hazard.simulationRunId &&
    session.simulationRunId &&
    hazard.simulationRunId !== session.simulationRunId
  ) {
    return {
      eligible: false,
      status: "not_on_route",
      distanceAheadMeters: null,
      etaSeconds: null,
      explanation: "Hazard belongs to a different simulation run.",
    };
  }

  if (hazard.freshness === "stale" || hazard.freshness === "unknown") {
    return {
      eligible: false,
      status: "stale_observation",
      distanceAheadMeters: null,
      etaSeconds: null,
      explanation: `Observation freshness is ${hazard.freshness.toUpperCase()}; skipped rather than treating stale data as safe or triggering a stale warning.`,
    };
  }

  if (hazard.confidence < 0.5) {
    return {
      eligible: false,
      status: "low_confidence",
      distanceAheadMeters: null,
      etaSeconds: null,
      explanation: `Confidence (${hazard.confidence.toFixed(2)}) is below 0.50 dispatch threshold.`,
    };
  }

  const matchedSeg = session.matchedSegments.find(
    (m) =>
      m.segmentId === hazard.segmentId &&
      normalizeDir(m.direction) === normalizeDir(hazard.direction)
  );

  if (!matchedSeg) {
    if (
      session.currentDirection &&
      normalizeDir(session.currentDirection) !== normalizeDir(hazard.direction)
    ) {
      return {
        eligible: false,
        status: "wrong_direction",
        distanceAheadMeters: null,
        etaSeconds: null,
        explanation: `Rejected: hazard is on the ${hazard.direction} carriageway (${hazard.segmentId}), opposite to driver's ${session.currentDirection} route.`,
      };
    }

    const proj = distanceAlongPolyline(session.routePath, { lat: hazard.lat, lng: hazard.lng });
    if (proj.crossTrackMeters <= 400) {
      return {
        eligible: false,
        status: "near_route",
        distanceAheadMeters: null,
        etaSeconds: null,
        explanation: `Rejected: hazard is ${Math.round(proj.crossTrackMeters)} m from route geometry but not matched to a directed segment on your route.`,
      };
    }

    return {
      eligible: false,
      status: "not_on_route",
      distanceAheadMeters: null,
      etaSeconds: null,
      explanation: `Rejected: segment ${hazard.segmentId} (${hazard.direction}) is not on the active route.`,
    };
  }

  const driverAlong = distanceAlongPolyline(session.routePath, session.currentPosition).alongMeters;
  const hazardAlong = distanceAlongPolyline(session.routePath, {
    lat: hazard.lat,
    lng: hazard.lng,
  }).alongMeters;
  const delta = Math.round(hazardAlong - driverAlong);

  if (delta < -400) {
    return {
      eligible: false,
      status: "behind_driver",
      distanceAheadMeters: null,
      etaSeconds: null,
      explanation: `Rejected: hazard is ${Math.abs(delta)} m behind the driver's current position.`,
    };
  }

  const status: RouteRelevanceStatus = delta <= 400 ? "on_route" : "ahead_on_route";
  let etaSeconds: number | null = null;
  if (
    delta > 400 &&
    session.distanceMeters &&
    session.durationSeconds &&
    session.distanceMeters > 0 &&
    session.durationSeconds > 0
  ) {
    const avgMps = session.distanceMeters / session.durationSeconds;
    if (avgMps > 1) etaSeconds = Math.round(delta / avgMps);
  }

  return {
    eligible: true,
    status,
    distanceAheadMeters: Math.max(0, delta),
    etaSeconds,
    explanation:
      status === "on_route"
        ? `Matched: driver is traversing affected ${hazard.direction} segment (${hazard.segmentId}).`
        : `Matched: hazard is ${(delta / 1000).toFixed(2)} km ahead on your ${hazard.direction} route (${hazard.segmentId}).`,
  };
}

export function interpolateScenarioPath(
  path: SimulationScenario["path"],
  timeSeconds: number
): { position: GeoCoord; headingDeg: number; segmentId: string; direction: string } | null {
  if (path.length === 0) return null;
  if (timeSeconds <= path[0].atSeconds || path.length === 1) {
    const heading =
      path.length > 1
        ? computeBearingDeg(
            { lat: path[0].lat, lng: path[0].lng },
            { lat: path[1].lat, lng: path[1].lng }
          )
        : 0;
    return {
      position: { lat: path[0].lat, lng: path[0].lng },
      headingDeg: Math.round(heading),
      segmentId: path[0].segmentId,
      direction: path[0].direction,
    };
  }

  const last = path[path.length - 1];
  if (timeSeconds >= last.atSeconds) {
    const prev = path[path.length - 2];
    return {
      position: { lat: last.lat, lng: last.lng },
      headingDeg: Math.round(
        computeBearingDeg({ lat: prev.lat, lng: prev.lng }, { lat: last.lat, lng: last.lng })
      ),
      segmentId: last.segmentId,
      direction: last.direction,
    };
  }

  for (let i = 1; i < path.length; i += 1) {
    const a = path[i - 1];
    const b = path[i];
    if (timeSeconds >= a.atSeconds && timeSeconds <= b.atSeconds) {
      const frac = (timeSeconds - a.atSeconds) / Math.max(0.001, b.atSeconds - a.atSeconds);
      return {
        position: {
          lat: Number((a.lat + (b.lat - a.lat) * frac).toFixed(6)),
          lng: Number((a.lng + (b.lng - a.lng) * frac).toFixed(6)),
        },
        headingDeg: Math.round(
          computeBearingDeg({ lat: a.lat, lng: a.lng }, { lat: b.lat, lng: b.lng })
        ),
        segmentId: frac < 0.99 ? a.segmentId : b.segmentId,
        direction: frac < 0.99 ? a.direction : b.direction,
      };
    }
  }
  return null;
}

export function validateSimulationScenario(
  scenario: SimulationScenario,
  segments: RoadSegment[],
  cameras: Camera[]
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  const segMap = new Map(segments.map((s) => [s.id, s]));
  const camMap = new Map(cameras.map((c) => [c.id, c]));

  if (!scenario.scenarioId) errors.push("Missing scenarioId.");
  if (scenario.durationSeconds <= 0) errors.push("durationSeconds must be positive.");
  if (scenario.path.length < 2) errors.push("Scenario path needs at least 2 nodes.");

  let prevT = -1;
  scenario.path.forEach((node, i) => {
    if (node.atSeconds < prevT) errors.push(`path[${i}].atSeconds is not monotonic.`);
    prevT = node.atSeconds;
    if (!isValidCoord(node.lat, node.lng)) errors.push(`path[${i}] has invalid coordinates.`);
    const seg = segMap.get(node.segmentId);
    if (!seg) errors.push(`path[${i}].segmentId "${node.segmentId}" not found in road_segments.`);
    else if (normalizeDir(seg.direction) !== normalizeDir(node.direction)) {
      errors.push(`path[${i}] direction "${node.direction}" mismatches segment "${seg.id}" (${seg.direction}).`);
    }
  });

  for (const cid of scenario.cameraIds) {
    if (!camMap.has(cid)) errors.push(`Camera "${cid}" not found in topology.`);
  }

  scenario.steps.forEach((st, i) => {
    if (st.atSeconds < 0 || st.atSeconds > scenario.durationSeconds) {
      errors.push(`steps[${i}].atSeconds (${st.atSeconds}) outside duration.`);
    }
    const seg = segMap.get(st.segmentId);
    if (!seg) errors.push(`steps[${i}].segmentId "${st.segmentId}" not found.`);
    else if (normalizeDir(seg.direction) !== normalizeDir(st.direction)) {
      errors.push(`steps[${i}] direction "${st.direction}" mismatches "${seg.id}" (${seg.direction}).`);
    }
    const cam = camMap.get(st.cameraId);
    if (!cam) errors.push(`steps[${i}].cameraId "${st.cameraId}" not found.`);
    else if (cam.segmentId !== st.segmentId) {
      errors.push(`steps[${i}] camera "${st.cameraId}" is mapped to "${cam.segmentId}", not "${st.segmentId}".`);
    }
    if (st.confidence < 0 || st.confidence > 1) errors.push(`steps[${i}].confidence out of [0,1].`);
    if (st.score < 0 || st.score > 1) errors.push(`steps[${i}].score out of [0,1].`);
  });

  return { valid: errors.length === 0, errors };
}
