import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/ahead/auth";
import { canAccessControlRoom, canAccessZone } from "@/lib/ahead/scope";
import { getZoneByIdOrCustom, getZoneWeather } from "@/lib/ahead/weather";

export async function GET(
  request: Request,
  context: { params: Promise<{ zoneId: string }> }
) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  if (!canAccessControlRoom(session.role)) {
    return NextResponse.json({ error: "Access denied." }, { status: 403 });
  }

  const { zoneId } = await context.params;
  const zone = await getZoneByIdOrCustom(zoneId);
  if (!zone) {
    return NextResponse.json({ error: "Zone not found." }, { status: 404 });
  }

  // Seed zones enforce zone-operator scope; custom highway-admin zones are admin-only
  if (
    session.role === "zone_operator" &&
    !(await canAccessZone(session, zoneId))
  ) {
    return NextResponse.json({ error: "Zone access denied." }, { status: 403 });
  }

  const url = new URL(request.url);
  const forceRefresh = url.searchParams.get("refresh") === "1";
  const weather = await getZoneWeather(zoneId, { forceRefresh });
  return NextResponse.json({ weather });
}
