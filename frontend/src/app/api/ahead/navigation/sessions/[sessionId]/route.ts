import { NextResponse } from "next/server";
import { refreshSessionWarnings } from "@/lib/ahead/hazard-engine";
import {
  getOperationsState,
  listWarnings,
  saveRouteSession,
} from "@/lib/ahead/operations-store";
import {
  isValidCoord,
  matchPointToDirectedSegment,
} from "@/lib/ahead/route-matching";
import { withOppositeCarriagewaySegments } from "@/lib/ahead/topology";
import type { GeoCoord } from "@/lib/ahead/types";

export async function GET(
  _request: Request,
  context: { params: Promise<{ sessionId: string }> }
) {
  const { sessionId } = await context.params;
  const session = getOperationsState().sessions.get(sessionId);
  if (!session) {
    return NextResponse.json({ error: "Session not found." }, { status: 404 });
  }
  return NextResponse.json({
    session,
    warnings: listWarnings({ sessionId }),
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ sessionId: string }> }
) {
  const { sessionId } = await context.params;
  const session = getOperationsState().sessions.get(sessionId);
  if (!session) {
    return NextResponse.json({ error: "Session not found." }, { status: 404 });
  }

  const body = (await request.json().catch(() => ({}))) as {
    position?: GeoCoord;
    headingDeg?: number;
  };

  if (body.position && isValidCoord(body.position.lat, body.position.lng)) {
    session.currentPosition = body.position;
    if (typeof body.headingDeg === "number" && Number.isFinite(body.headingDeg)) {
      session.currentHeadingDeg = body.headingDeg;
    }
    const segMatch = matchPointToDirectedSegment({
      lat: body.position.lat,
      lng: body.position.lng,
      headingDeg: session.currentHeadingDeg,
      segments: withOppositeCarriagewaySegments(),
    });
    if (segMatch.status === "matched" && segMatch.segmentId) {
      session.currentSegmentId = segMatch.segmentId;
      session.currentDirection = segMatch.direction;
    }
    session.updatedAt = new Date().toISOString();
    await saveRouteSession(session);
    await refreshSessionWarnings(sessionId);
  }

  return NextResponse.json({
    session,
    warnings: listWarnings({ sessionId }),
  });
}
