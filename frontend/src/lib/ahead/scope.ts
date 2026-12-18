import {
  getAllCameras,
  getAllSegments,
  getAllZones,
  getCameraById,
  getIncidentsFromDb,
  getOrganizationAndHighway,
  getZoneById,
} from "@/lib/ahead/repository";
import type {
  ResponderTaskSummary,
  SessionPayload,
  UserRole,
} from "@/lib/ahead/types";

export function canAccessControlRoom(role: UserRole): boolean {
  return role === "highway_admin" || role === "zone_operator";
}

export async function canAccessZone(
  session: SessionPayload,
  zoneId: string
): Promise<boolean> {
  if (session.role === "highway_admin") {
    const zone = await getZoneById(zoneId);
    return Boolean(zone && zone.highwayId === session.scope.highwayId);
  }
  if (session.role === "zone_operator") {
    return session.scope.zoneIds.includes(zoneId);
  }
  return false;
}

export async function canAccessCamera(
  session: SessionPayload,
  cameraId: string
): Promise<boolean> {
  const cam = await getCameraById(cameraId);
  if (!cam) return false;
  return canAccessZone(session, cam.zoneId);
}

export function canAccessResponderSurface(role: UserRole): boolean {
  return role === "field_responder" || role === "highway_admin";
}

export async function getScopedDataForSession(session: SessionPayload) {
  const { organization, highway } = await getOrganizationAndHighway();

  if (!canAccessControlRoom(session.role)) {
    return {
      organization,
      highway,
      zones: [],
      segments: [],
      cameras: [],
      alerts: [],
      responderAssignments: [],
    };
  }

  const [allZones, allSegments, allCameras, allIncidents] = await Promise.all([
    getAllZones(),
    getAllSegments(),
    getAllCameras(),
    getIncidentsFromDb(),
  ]);

  const zones =
    session.role === "highway_admin"
      ? allZones.filter((z) => z.highwayId === session.scope.highwayId)
      : allZones.filter((z) => session.scope.zoneIds.includes(z.id));

  const allowedZoneIds = new Set(zones.map((z) => z.id));
  const segments = allSegments.filter((s) => allowedZoneIds.has(s.zoneId));
  const cameras = allCameras.filter((c) => allowedZoneIds.has(c.zoneId));
  const alerts = allIncidents.filter((a) => allowedZoneIds.has(a.zoneId));

  return {
    organization,
    highway,
    zones,
    segments,
    cameras,
    alerts,
    responderAssignments: [],
  };
}

export function getScopedResponderTasks(
  _session: SessionPayload
): ResponderTaskSummary[] {
  void _session;
  return [];
}
