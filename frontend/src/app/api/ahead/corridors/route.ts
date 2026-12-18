import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/ahead/auth";
import { canAccessCamera, canAccessControlRoom, canAccessZone } from "@/lib/ahead/scope";
import {
  getAllCameras,
  getOrganizationAndHighway,
  listCorridorsFromStore,
  persistCorridorToStore,
  recordAuditToStore,
} from "@/lib/ahead/repository";
import { validateThreeCameraOrder } from "@/lib/ahead/corridor";
import type { CorridorCameraInput, CorridorSession } from "@/lib/ahead/types";
import { getZoneByIdOrCustom, getZoneWeather } from "@/lib/ahead/weather";

export async function GET() {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  if (!canAccessControlRoom(session.role)) {
    return NextResponse.json(
      { error: "Corridor intelligence sessions are restricted to highway admins and zone operators." },
      { status: 403 }
    );
  }
  const all = await listCorridorsFromStore();
  let sessions = all;
  if (session.role !== "highway_admin") {
    const allowed = await Promise.all(
      all.map((s) => canAccessZone(session, s.zoneId))
    );
    sessions = all.filter((_, i) => allowed[i]);
  }
  return NextResponse.json({ sessions });
}

export async function POST(request: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  if (!canAccessControlRoom(session.role)) {
    return NextResponse.json(
      { error: "Only highway admins and zone operators can create corridor sessions." },
      { status: 403 }
    );
  }

  const body = (await request.json().catch(() => ({}))) as {
    title?: string;
    zoneId?: string;
    cameraIds?: string[];
    recordingTimestamps?: Record<string, string>;
  };

  const zoneId = body.zoneId?.trim() || "zone-b";
  if (session.role === "zone_operator" && !(await canAccessZone(session, zoneId))) {
    return NextResponse.json(
      { error: "Access denied for this zone." },
      { status: 403 }
    );
  }
  const zone = await getZoneByIdOrCustom(zoneId);
  if (!zone) {
    return NextResponse.json({ error: "Selected zone not found." }, { status: 404 });
  }

  const rawCameraIds = Array.isArray(body.cameraIds) ? body.cameraIds : [];
  if (session.role === "zone_operator") {
    for (const cid of rawCameraIds) {
      if (!(await canAccessCamera(session, cid))) {
        return NextResponse.json(
          { error: "Zone operators can only include cameras within their assigned zone." },
          { status: 403 }
        );
      }
    }
  }
  const [allCameras, { highway }] = await Promise.all([
    getAllCameras(),
    getOrganizationAndHighway(),
  ]);
  const cameras: CorridorCameraInput[] = rawCameraIds.map((camId, idx) => {
    const cam = allCameras.find((c) => c.id === camId);
    return {
      cameraId: camId,
      orderIndex: idx,
      zoneId: cam?.zoneId ?? zoneId,
      segmentId: cam?.segmentId ?? "",
      recordingTimestamp:
        body.recordingTimestamps?.[camId] || new Date().toISOString(),
      sourceMode: "uploaded_clip",
      jobId: null,
    };
  });

  const validation = await validateThreeCameraOrder(cameras);
  if (!validation.valid) {
    return NextResponse.json(
      { error: validation.errors.join(" ") },
      { status: 400 }
    );
  }

  const weather = await getZoneWeather(zoneId);

  const corridorSession: CorridorSession = {
    sessionId: `cor-${crypto.randomUUID().slice(0, 8)}`,
    title:
      body.title?.trim().slice(0, 100) ||
      `${zone.name} · 3-Camera Corridor Analysis`,
    highwayId: highway.id,
    direction: "Southbound",
    zoneId,
    createdBy: session.name,
    createdAt: new Date().toISOString(),
    status: "collecting_evidence",
    cameras,
    weather,
  };

  await persistCorridorToStore(corridorSession);
  await recordAuditToStore({
    actor: session.name,
    action: "Corridor Session Created",
    zoneId,
    sessionId: corridorSession.sessionId,
    details: `3-camera corridor (${cameras.map((c) => c.cameraId).join(" → ")}) initialized.`,
    dataSource: "Operator-Reported",
  });
  return NextResponse.json({ session: corridorSession }, { status: 201 });
}
