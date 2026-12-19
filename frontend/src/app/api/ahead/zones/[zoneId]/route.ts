import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/ahead/auth";
import { getAllCameras, getAllSegments, getZoneById } from "@/lib/ahead/repository";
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
  const zone = await getZoneById(zoneId);
  if (!zone) {
    return NextResponse.json({ error: "Zone not found." }, { status: 404 });
  }

  if (!(await canAccessZone(session, zoneId))) {
    return NextResponse.json(
      {
        error: `Access denied. Your account (${session.role}) is not authorized to access ${zone.name}.`,
      },
      { status: 403 }
    );
  }

  const [allSegments, allCameras] = await Promise.all([
    getAllSegments(),
    getAllCameras(),
  ]);
  const segments = allSegments.filter((s) => s.zoneId === zoneId);
  const cameras = allCameras.filter((c) => c.zoneId === zoneId);

  return NextResponse.json({
    zone,
    segments,
    cameras,
  });
}
