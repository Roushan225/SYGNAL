import { NextResponse } from "next/server";
import { getAlert, ingestReadings, resetDetector, warnAuthority, type VehicleReading } from "@/lib/ahead/accident";
import { getServerSession } from "@/lib/ahead/auth";
import { saveHazardIncident } from "@/lib/ahead/operations-store";
import { forgetCachedIncidents } from "@/lib/ahead/repository";
import { logStep } from "@/lib/ahead/response-log";
import { makeTicket } from "@/lib/ahead/ring-ticket";
import { placeOnDemoRoad } from "@/lib/ahead/demo-road";
import { parseRoad, roadLabel } from "@/lib/ahead/road";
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

/** A batch of anonymous vehicle pings. `notify: false` detects and files the incident without sending messages; `fresh: true` starts a new run; `road` names the place; `authority: true` alerts the control room on Telegram. */
export async function POST(request: Request) {
  const denied = await refuse();
  if (denied) return denied;

  const body = (await request.json().catch(() => null)) as { readings?: VehicleReading[]; notify?: boolean; fresh?: boolean; road?: unknown; authority?: boolean } | null;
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

  // in the same request as the readings, so it clears the server that handles them
  if (body?.fresh) resetDetector();
  const raised = await ingestReadings(readings, body?.notify !== false);
  const road = parseRoad(body?.road);
  if (raised && road) {
    const label = roadLabel(road);
    raised.segmentId = label;
    raised.messageEn = `Accident ${raised.warningDistanceM} m ahead on ${label}. Traffic has stopped in fog. Slow down now.`;
    raised.messageHi = `${label}: ${raised.messageHi}`;
  }
  let authority;
  // a repeat is the same accident, which is in the queue already
  if (raised && !raised.repeat) {
    const at = new Date(raised.detectedAt).toISOString();
    const place = placeOnDemoRoad(raised.segmentId);
    // also file it in the existing incident queue (database when configured, memory otherwise).
    // Waited for, because a hosted server may stop as soon as it has answered
    // the control room hears of it at once; the drivers when the car behind is warned
    const [telegram] = await Promise.all([body?.authority ? warnAuthority(raised) : undefined, saveHazardIncident({
      hazardId: raised.alertId,
      correlationKey: `accident:${raised.segmentId}`,
      hazardCategory: "confirmed_incident",
      severity: "high",
      status: "published",
      title: `Sudden stop detected at ${raised.segmentId}`,
      summary: `${raised.vehiclesStopped} vehicles stopped in fog. Cars behind are warned automatically.`,
      recommendedAction: "Send patrol to verify and clear.",
      zoneId: place?.zoneId ?? "zone-a",
      segmentId: place?.segmentId ?? "seg-a1",
      segmentName: raised.segmentId,
      direction: road?.direction ?? "Eastbound",
      lat: place?.lat ?? 0,
      lng: place?.lng ?? 0,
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
    })]);
    authority = telegram;
    if (raised.detectedOn === "lambda") logStep(raised.alertId, "lambda");
    if (telegram) logStep(raised.alertId, "authority", telegram.status === "sent");
    forgetCachedIncidents();
  }
  const alert = getAlert();
  return NextResponse.json({ alert, ticket: alert ? makeTicket(alert) : null, authority });
}
