import { NextResponse } from "next/server";
import { warnAuthority, warnDriver } from "@/lib/ahead/accident";
import { getServerSession } from "@/lib/ahead/auth";
import { placeOnDemoRoad, safeStopBefore } from "@/lib/ahead/demo-road";
import { logStep } from "@/lib/ahead/response-log";
import { readTicket } from "@/lib/ahead/ring-ticket";
import { canAccessControlRoom } from "@/lib/ahead/scope";

// alerts already sent from this server, so one detection does not ring the phone over and over
const sent = new Set<string>();

/** Sends the driver's Telegram warning, then the control room's, then the safe place to stop, for an alert the detector raised. It cannot send without that alert's ticket. */
export async function POST(request: Request) {
  const session = await getServerSession();
  if (!session || !canAccessControlRoom(session.role)) {
    return NextResponse.json({ error: "Control-room sign-in required." }, { status: session ? 403 : 401 });
  }
  const body = (await request.json().catch(() => null)) as { ticket?: unknown } | null;
  const alert = readTicket(body?.ticket);
  if (!alert) return NextResponse.json({ error: "No accident has been detected." }, { status: 409 });
  if (sent.has(alert.alertId)) return NextResponse.json({ phone: { status: "sent", detail: "Already sent" } });
  sent.add(alert.alertId);
  const phone = await warnDriver(alert);
  logStep(alert.alertId, "driver", phone.status === "sent");
  if (phone.status !== "sent") {
    sent.delete(alert.alertId);
    return NextResponse.json({ phone });
  }
  // the control room's message carries the same words, so it must not arrive before the driver's
  await new Promise((done) => setTimeout(done, 1500));
  const authority = await warnAuthority(alert);
  logStep(alert.alertId, "authority", authority.status === "sent");
  // a second message for drivers further back, when the road has a place to pull over
  const place = placeOnDemoRoad(alert.segmentId);
  const stop = place && safeStopBefore(place.km);
  if (!stop) return NextResponse.json({ phone });
  const before = Math.round((place.km - stop.km) * 10) / 10;
  // n8n starts each message on its own, so a short gap keeps them in order
  await new Promise((done) => setTimeout(done, 1500));
  const safeStop = await warnDriver({
    ...alert,
    messageEn: `🅿️ If you are further back: stop at ${stop.name}, ${before} km before the accident. Wait there until the road is clear. (Simulated)`,
    messageHi: `अगर आप पीछे हैं: दुर्घटना से ${before} किमी पहले ${stop.name} पर रुकें। रास्ता साफ़ होने तक वहीं रुकें।`,
  });
  logStep(alert.alertId, "safeStop", safeStop.status === "sent");
  return NextResponse.json({ phone, safeStop });
}
