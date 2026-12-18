import { NextResponse } from "next/server";
import { DEMO_CAMERAS, DEMO_SEGMENTS, DEMO_ZONES } from "@/data/ahead-seed";
import { getServerSession } from "@/lib/ahead/auth";
import { canAccessZone } from "@/lib/ahead/scope";

export async function GET(
  _request: Request,
  context: { params: Promise<{ zoneId: string }> }
) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const { zoneId } = await context.params;
  const zone = DEMO_ZONES.find((z) => z.id === zoneId);
  if (!zone) {
    return NextResponse.json({ error: "Zone not found." }, { status: 404 });
  }

  if (!canAccessZone(session, zoneId)) {
    return NextResponse.json(
      {
        error: `Access denied. Your account (${session.role}) is not authorized to access ${zone.name}.`,
      },
      { status: 403 }
    );
  }

  const segments = DEMO_SEGMENTS.filter((s) => s.zoneId === zoneId);
  const cameras = DEMO_CAMERAS.filter((c) => c.zoneId === zoneId);

  return NextResponse.json({
    simulated: true,
    zone,
    segments,
    cameras,
  });
}
