import {
  DEMO_ALERTS,
  DEMO_CAMERAS,
  DEMO_HIGHWAY,
  DEMO_ORGANIZATION,
  DEMO_RESPONDER_TASKS,
  DEMO_SEGMENTS,
  DEMO_ZONES,
} from "@/data/ahead-seed";
import type { SessionPayload, UserRole } from "@/lib/ahead/types";

export function canAccessControlRoom(role: UserRole): boolean {
  return role === "highway_admin" || role === "zone_operator";
}

export function canAccessZone(session: SessionPayload, zoneId: string): boolean {
  if (session.role === "highway_admin") {
    return DEMO_ZONES.some((z) => z.id === zoneId && z.highwayId === session.scope.highwayId);
  }
  if (session.role === "zone_operator") {
    return session.scope.zoneIds.includes(zoneId);
  }
  return false;
}

export function canAccessCamera(session: SessionPayload, cameraId: string): boolean {
  const cam = DEMO_CAMERAS.find((c) => c.id === cameraId);
  if (!cam) return false;
  return canAccessZone(session, cam.zoneId);
}

export function canAccessResponderSurface(role: UserRole): boolean {
  return role === "field_responder" || role === "highway_admin";
}

export function getScopedDataForSession(session: SessionPayload) {
  if (!canAccessControlRoom(session.role)) {
    return {
      organization: DEMO_ORGANIZATION,
      highway: DEMO_HIGHWAY,
      zones: [],
      segments: [],
      cameras: [],
      alerts: [],
      responderAssignments: [],
    };
  }

  const zones = DEMO_ZONES.filter((z) => canAccessZone(session, z.id));
  const allowedZoneIds = new Set(zones.map((z) => z.id));
  const segments = DEMO_SEGMENTS.filter((s) => allowedZoneIds.has(s.zoneId));
  const cameras = DEMO_CAMERAS.filter((c) => allowedZoneIds.has(c.zoneId));
  const alerts = DEMO_ALERTS.filter((a) => allowedZoneIds.has(a.zoneId));
  const responderAssignments = DEMO_RESPONDER_TASKS.filter(
    (t) => allowedZoneIds.has(t.zoneId) && t.status !== "Resolved"
  );

  return {
    organization: DEMO_ORGANIZATION,
    highway: DEMO_HIGHWAY,
    zones,
    segments,
    cameras,
    alerts,
    responderAssignments,
  };
}

export function getScopedResponderTasks(session: SessionPayload) {
  if (session.role === "highway_admin") {
    return DEMO_RESPONDER_TASKS;
  }
  if (session.role === "field_responder") {
    return DEMO_RESPONDER_TASKS.filter(
      (task) => task.responderUnitId === session.scope.responderUnitId
    );
  }
  return [];
}
