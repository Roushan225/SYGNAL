import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/ahead/auth";
import { getOrganizationAndHighway, recordAuditToStore } from "@/lib/ahead/repository";
import type { CustomZoneRecord } from "@/lib/ahead/types";
import {
  calculatePolygonCentroid,
  findCamerasInPolygon,
  readCustomZones,
  saveCustomZone,
} from "@/lib/ahead/weather";

export async function GET() {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  if (session.role !== "highway_admin") {
    return NextResponse.json(
      { error: "Custom map zones are restricted to Highway Control Room Admins." },
      { status: 403 }
    );
  }
  const zones = await readCustomZones();
  return NextResponse.json({ zones });
}

export async function POST(request: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  if (session.role !== "highway_admin") {
    return NextResponse.json(
      { error: "Only Highway Control Room Admins can create map zones." },
      { status: 403 }
    );
  }

  const body = (await request.json().catch(() => ({}))) as {
    name?: string;
    description?: string;
    polygon?: [number, number][];
  };

  if (
    !body.name ||
    !Array.isArray(body.polygon) ||
    body.polygon.length < 3 ||
    body.polygon.some(
      (pt) =>
        !Array.isArray(pt) ||
        pt.length !== 2 ||
        typeof pt[0] !== "number" ||
        typeof pt[1] !== "number"
    )
  ) {
    return NextResponse.json(
      { error: "Provide a zone name and at least 3 valid [lat, lng] polygon points." },
      { status: 400 }
    );
  }

  const centroid = calculatePolygonCentroid(body.polygon);
  const [associatedCameraIds, { highway }] = await Promise.all([
    findCamerasInPolygon(body.polygon),
    getOrganizationAndHighway(),
  ]);

  const record: CustomZoneRecord = {
    id: `zone-custom-${crypto.randomUUID().slice(0, 6)}`,
    highwayId: highway.id,
    name: body.name.trim().slice(0, 80),
    corridorRange: "Custom Map Polygon",
    description:
      body.description?.trim().slice(0, 200) ||
      "Administrator-defined map zone for weather & corridor correlation.",
    center: centroid,
    polygon: body.polygon,
    associatedCameraIds,
    isSimulated: false,
    createdBy: session.name,
    createdAt: new Date().toISOString(),
  };

  await saveCustomZone(record);
  await recordAuditToStore({
    actor: session.name,
    action: "Custom Highway Zone Created",
    zoneId: record.id,
    details: `Zone "${record.name}" mapped with ${record.associatedCameraIds.length} associated camera(s).`,
    dataSource: "Operator-Reported",
  });
  return NextResponse.json({ zone: record }, { status: 201 });
}
