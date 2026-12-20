import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/ahead/auth";
import { warnDriver } from "@/lib/ahead/accident";
import { nearestPolice, placeOnDemoRoad } from "@/lib/ahead/demo-road";
import { logStep, stepsFor } from "@/lib/ahead/response-log";
import { setAccidentStatus } from "@/lib/ahead/repository";
import { canAccessControlRoom, getScopedDataForSession } from "@/lib/ahead/scope";

/** The newest accident the detector filed in the last few minutes, for the control room's pop-up. */
export async function GET() {
  const session = await getServerSession();
  if (!session || !canAccessControlRoom(session.role)) {
    return NextResponse.json({ error: "Control-room sign-in required." }, { status: session ? 403 : 401 });
  }
  const { alerts } = await getScopedDataForSession(session);
  const incident = alerts.find((a) => a.id.startsWith("acc-") && Date.now() - Date.parse(a.reportedAt) < 15 * 60_000);
  return NextResponse.json({ incident: incident ?? null, steps: incident ? stepsFor(incident.id) : [], now: Date.now() });
}

/** The officer sends a patrol, then marks the road cleared. The driver map follows. */
export async function POST(request: Request) {
  const session = await getServerSession();
  if (!session || !canAccessControlRoom(session.role)) {
    return NextResponse.json({ error: "Control-room sign-in required." }, { status: session ? 403 : 401 });
  }
  const body = (await request.json().catch(() => null)) as { id?: unknown; status?: unknown; notify?: boolean } | null;
  const status = body?.status;
  if (typeof body?.id !== "string" || (status !== "patrol_sent" && status !== "cleared")) {
    return NextResponse.json({ error: "id and a status are required." }, { status: 400 });
  }
  const { alerts } = await getScopedDataForSession(session);
  const incident = alerts.find((a) => a.id === body.id);
  if (!incident || !(await setAccidentStatus(incident.id, status))) {
    return NextResponse.json({ error: "No such accident." }, { status: 404 });
  }
  if (status === "cleared") logStep(incident.id, "cleared");
  // the patrol is told once; its message goes through the n8n workflow that prints any text
  if (status !== "patrol_sent" || incident.status === "patrol_sent" || body.notify === false) {
    return NextResponse.json({ status });
  }
  const label = incident.title.replace("Sudden stop detected at ", "");
  const place = placeOnDemoRoad(label);
  const police = place && nearestPolice(place.km);
  const to = police ? `${police.name}, ${police.km} km away` : "nearest highway patrol";
  const patrol = await warnDriver({
    alertId: incident.id,
    segmentId: label,
    warningDistanceM: 0,
    vehiclesStopped: 0,
    messageEn: `🚓 PATROL DISPATCH to ${to}. Accident at ${label}. ${incident.summary.split(".")[0]}. Go now. (Simulated)`,
    messageHi: `गश्ती दल: ${label} पर दुर्घटना। तुरंत पहुँचें।`,
  });
  logStep(incident.id, "patrol", patrol.status === "sent");
  return NextResponse.json({ status, patrol, to });
}
