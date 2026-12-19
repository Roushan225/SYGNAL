import { NextResponse } from "next/server";
import { getAlert, ingestReadings, resetDetector, type VehicleReading } from "@/lib/ahead/accident";
import { getServerSession } from "@/lib/ahead/auth";
import { saveHazardIncident } from "@/lib/ahead/operations-store";
import { canAccessControlRoom } from "@/lib/ahead/scope";

async function refuse() {
  const session = await getServerSession();
  if (session && canAccessControlRoom(session.role)) return null;
  return NextResponse.json({ error: "Control-room sign-in required." }, { status: session ? 403 : 401 });
}

export async function GET() {
  return (await refuse()) ?? NextResponse.json({ alert: getAlert() });
}

export async function DELETE() {
  const denied = await refuse();
  if (denied) return denied;
  resetDetector();
  return NextResponse.json({ alert: null });
}

/** A batch of anonymous vehicle pings. */
export async function POST(request: Request) {
  const denied = await refuse();
  if (denied) return denied;

  const body = (await request.json().catch(() => null)) as { readings?: VehicleReading[] } | null;
  const readings = (body?.readings ?? [])
    .filter(
      (r) =>
        typeof r?.vehicleId === "string" &&
        Number.isFinite(r.km) &&
        Number.isFinite(r.speedKmh) &&
        Number.isFinite(r.observedAt)
    )
    .slice(0, 100);
  if (readings.length === 0) {
    return NextResponse.json({ error: "readings are required." }, { status: 400 });
  }

  const raised = await ingestReadings(readings);
  if (raised) {
    const at = new Date(raised.detectedAt).toISOString();
    // also file it in the existing incident queue (database when configured, memory otherwise)
    await saveHazardIncident({
      hazardId: raised.alertId,
      correlationKey: `accident:${raised.segmentId}`,
      hazardCategory: "confirmed_incident",
      severity: "high",
      status: "published",
      title: `Sudden stop detected at ${raised.segmentId}`,
      summary: `${raised.vehiclesStopped} vehicles stopped. Drivers warned automatically.`,
      recommendedAction: "Send patrol to verify and clear.",
      zoneId: "zone-a",
      segmentId: "seg-a1",
      segmentName: raised.segmentId,
      direction: "Eastbound",
      lat: 0,
      lng: 0,
      cameraIds: [],
      observationIds: [],
      observationCount: raised.vehiclesStopped,
      confidence: 0.85,
      freshness: "fresh",
      evidenceRef: null,
      sourceType: "simulated",
      simulationRunId: null,
      isSimulated: true,
      firstObservedAt: at,
      lastObservedAt: at,
      updatedAt: at,
      expiresAt: new Date(raised.detectedAt + 5 * 60_000).toISOString(),
    });
  }
  return NextResponse.json({ alert: getAlert() });
}
