import { connection, NextResponse } from "next/server";
import { placeOnDemoRoad } from "@/lib/ahead/demo-road";
import { getIncidentsFromDb } from "@/lib/ahead/repository";

const SHOWN_FOR_MS = 15 * 60_000;

/** The newest accident the detector found on the demo road, for the driver map. Open to drivers, so only the place and the count. */
export async function GET() {
  await connection();
  const incidents = await getIncidentsFromDb().catch(() => []);
  const newest = incidents.find((i) => i.id.startsWith("acc-") && Date.now() - Date.parse(i.reportedAt) < SHOWN_FOR_MS);
  const place = newest && placeOnDemoRoad(newest.title);
  if (!newest || !place) return NextResponse.json({ accident: null });
  return NextResponse.json({ accident: { id: newest.id, km: place.km, summary: newest.summary, reportedAt: newest.reportedAt, status: newest.status } });
}
