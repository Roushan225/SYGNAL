import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/ahead/auth";
import { dispatchHazardToRelevantRoutes } from "@/lib/ahead/hazard-engine";
import {
  getOperationsState,
  listHazards,
  saveRouteSession,
} from "@/lib/ahead/operations-store";
import {
  computeBearingDeg,
  isValidCoord,
  matchPointToDirectedSegment,
  matchRouteToDirectedSegments,
  polylineLengthMeters,
} from "@/lib/ahead/route-matching";
import { withOppositeCarriagewaySegments } from "@/lib/ahead/topology";
import type { DriverRouteSession, GeoCoord } from "@/lib/ahead/types";

export async function GET() {
  const state = getOperationsState();
  const sessions = Array.from(state.sessions.values()).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
  return NextResponse.json({ sessions });
}

export async function POST(request: Request) {
  const authSession = await getServerSession();
  const body = (await request.json().catch(() => ({}))) as {
    label?: string;
    mode?: "live" | "simulation";
    originLabel?: string;
    origin?: GeoCoord;
    destinationLabel?: string;
    destination?: GeoCoord;
    routeProvider?: string;
    routePath?: GeoCoord[];
    distanceMeters?: number | null;
    durationSeconds?: number | null;
  };

  if (
    !body.origin ||
    !body.destination ||
    !isValidCoord(body.origin.lat, body.origin.lng) ||
    !isValidCoord(body.destination.lat, body.destination.lng)
  ) {
    return NextResponse.json(
      { error: "Valid WGS84 origin and destination coordinates are required." },
      { status: 400 }
    );
  }

  const routePath =
    Array.isArray(body.routePath) && body.routePath.length >= 2
      ? body.routePath.filter((p) => isValidCoord(p.lat, p.lng))
      : [body.origin, body.destination];

  const segments = withOppositeCarriagewaySegments();
  const routeMatch = matchRouteToDirectedSegments(routePath, segments);
  const heading =
    routePath.length >= 2
      ? Math.round(computeBearingDeg(routePath[0], routePath[1]))
      : 0;
  const startMatch = matchPointToDirectedSegment({
    lat: body.origin.lat,
    lng: body.origin.lng,
    headingDeg: heading,
    segments,
  });

  const nowIso = new Date().toISOString();
  const mode: "live" | "simulation" = body.mode === "live" ? "live" : "simulation";

  const session: DriverRouteSession = {
    sessionId: `nav-${crypto.randomUUID().slice(0, 8)}`,
    subjectId: authSession?.userId ?? null,
    label: body.label?.trim() || (mode === "live" ? "Live driver" : "Demo driver"),
    mode,
    simulationRunId: null,
    status: "active",
    originLabel: body.originLabel?.trim() || "Origin",
    origin: body.origin,
    destinationLabel: body.destinationLabel?.trim() || "Destination",
    destination: body.destination,
    routeProvider: body.routeProvider?.trim() || "nh-xx-corridor-graph",
    routePath,
    distanceMeters:
      typeof body.distanceMeters === "number"
        ? Math.round(body.distanceMeters)
        : Math.round(polylineLengthMeters(routePath)),
    durationSeconds:
      typeof body.durationSeconds === "number"
        ? Math.round(body.durationSeconds)
        : null,
    currentPosition: body.origin,
    currentHeadingDeg: heading,
    currentSegmentId: routeMatch.matches[0]?.segmentId ?? startMatch.segmentId ?? null,
    currentDirection: routeMatch.matches[0]?.direction ?? startMatch.direction ?? null,
    routeMatchStatus: routeMatch.status,
    matchedSegments: routeMatch.matches,
    createdAt: nowIso,
    updatedAt: nowIso,
    endedAt: null,
  };

  await saveRouteSession(session);

  // Immediately evaluate any already-approved real hazards against this new route
  for (const haz of listHazards()) {
    if (!haz.isSimulated && (haz.status === "approved" || haz.status === "published")) {
      await dispatchHazardToRelevantRoutes(haz);
    }
  }

  return NextResponse.json({ session }, { status: 201 });
}
