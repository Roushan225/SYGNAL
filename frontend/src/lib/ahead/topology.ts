import {
  DEMO_CAMERAS,
  DEMO_HIGHWAY,
  DEMO_ORGANIZATION,
  DEMO_SEGMENTS,
  DEMO_ZONES,
} from "@/data/ahead-seed";
import type {
  Camera,
  DemoWaypoint,
  Highway,
  Organization,
  RoadSegment,
  Zone,
} from "@/lib/ahead/types";

/**
 * Opposite-carriageway (Northbound) topology paired with NH-XX Southbound segments.
 * Offset east by ~0.0018 deg so carriageways remain visually distinct on the map
 * and directional matching strictly rejects opposite-carriageway hazards.
 * Explicitly labelled as synthetic demo topology.
 */
const NORTHBOUND_OFFSET_LNG = 0.0018;

export const NORTHBOUND_CORRIDOR_SEGMENTS: RoadSegment[] = [
  {
    id: "seg-c2-nb",
    highwayId: DEMO_HIGHWAY.id,
    zoneId: "zone-c",
    name: "Segment C2 (KM 46–40 Northbound)",
    direction: "Northbound",
    upstreamSegmentIds: [],
    downstreamSegmentIds: ["seg-c1-nb"],
    coordinates: [
      [27.74, 77.74 + NORTHBOUND_OFFSET_LNG],
      [27.78, 77.71 + NORTHBOUND_OFFSET_LNG],
    ],
    riskLevel: "normal",
    isSimulated: true,
  },
  {
    id: "seg-c1-nb",
    highwayId: DEMO_HIGHWAY.id,
    zoneId: "zone-c",
    name: "Segment C1 (KM 40–34 Northbound)",
    direction: "Northbound",
    upstreamSegmentIds: ["seg-c2-nb"],
    downstreamSegmentIds: ["seg-b2-nb"],
    coordinates: [
      [27.78, 77.71 + NORTHBOUND_OFFSET_LNG],
      [27.82, 77.68 + NORTHBOUND_OFFSET_LNG],
    ],
    riskLevel: "normal",
    isSimulated: true,
  },
  {
    id: "seg-b2-nb",
    highwayId: DEMO_HIGHWAY.id,
    zoneId: "zone-b",
    name: "Segment B2 (KM 34–28 Northbound)",
    direction: "Northbound",
    upstreamSegmentIds: ["seg-c1-nb"],
    downstreamSegmentIds: ["seg-b1-nb"],
    coordinates: [
      [27.82, 77.68 + NORTHBOUND_OFFSET_LNG],
      [27.87, 77.64 + NORTHBOUND_OFFSET_LNG],
    ],
    riskLevel: "normal",
    isSimulated: true,
  },
  {
    id: "seg-b1-nb",
    highwayId: DEMO_HIGHWAY.id,
    zoneId: "zone-b",
    name: "Segment B1 (KM 28–22 Northbound)",
    direction: "Northbound",
    upstreamSegmentIds: ["seg-b2-nb"],
    downstreamSegmentIds: ["seg-a2-nb"],
    coordinates: [
      [27.87, 77.64 + NORTHBOUND_OFFSET_LNG],
      [27.92, 77.602 + NORTHBOUND_OFFSET_LNG],
    ],
    riskLevel: "normal",
    isSimulated: true,
  },
  {
    id: "seg-a2-nb",
    highwayId: DEMO_HIGHWAY.id,
    zoneId: "zone-a",
    name: "Segment A2 (KM 22–16 Northbound)",
    direction: "Northbound",
    upstreamSegmentIds: ["seg-b1-nb"],
    downstreamSegmentIds: ["seg-a1-nb"],
    coordinates: [
      [27.92, 77.602 + NORTHBOUND_OFFSET_LNG],
      [27.96, 77.572 + NORTHBOUND_OFFSET_LNG],
    ],
    riskLevel: "normal",
    isSimulated: true,
  },
  {
    id: "seg-a1-nb",
    highwayId: DEMO_HIGHWAY.id,
    zoneId: "zone-a",
    name: "Segment A1 (KM 16–10 Northbound)",
    direction: "Northbound",
    upstreamSegmentIds: ["seg-a2-nb"],
    downstreamSegmentIds: [],
    coordinates: [
      [27.96, 77.572 + NORTHBOUND_OFFSET_LNG],
      [27.99, 77.55 + NORTHBOUND_OFFSET_LNG],
    ],
    riskLevel: "normal",
    isSimulated: true,
  },
];

export const OPPOSITE_DEMO_CAMERAS: Camera[] = [
  {
    id: "cam-4-nb",
    highwayId: DEMO_HIGHWAY.id,
    zoneId: "zone-b",
    segmentId: "seg-b1-nb",
    name: "Camera 4N — KM 24 Northbound",
    locationLabel: "KM 24.0 · Zone B (Opposite Carriageway)",
    lat: 27.898,
    lng: 77.619 + NORTHBOUND_OFFSET_LNG,
    sourceType: "simulated",
    connectionStatus: "online",
    calibratedForSpeed: false,
    lastUpdatedAt: new Date().toISOString(),
    reliabilityNote:
      "Opposite-carriageway camera (Northbound) used to verify directional rejection.",
    observationSummary: {
      vehicleDensity: "low",
      relativeMovement: "fast",
      fogIndicator: "clear",
      imageQuality: "good",
      observedAt: new Date().toISOString(),
    },
    isSimulated: true,
  },
];

export const CORRIDOR_DEMO_WAYPOINTS: DemoWaypoint[] = [
  {
    id: "wp-km10",
    label: "NH-XX North Approach (KM 10)",
    sublabel: "Zone A · Southbound Entry",
    lat: 27.99,
    lng: 77.55,
    segmentId: "seg-a1",
    direction: "Southbound",
    kmMarker: 10,
  },
  {
    id: "wp-km18",
    label: "KM 18 Overpass Plaza",
    sublabel: "Zone A · Southbound",
    lat: 27.946,
    lng: 77.583,
    segmentId: "seg-a2",
    direction: "Southbound",
    kmMarker: 18,
  },
  {
    id: "wp-km24",
    label: "KM 24 River Bridge (Fog Basin)",
    sublabel: "Zone B · Southbound",
    lat: 27.898,
    lng: 77.619,
    segmentId: "seg-b1",
    direction: "Southbound",
    kmMarker: 24,
  },
  {
    id: "wp-km30",
    label: "KM 30 Basin Fog Pocket",
    sublabel: "Zone B · Southbound",
    lat: 27.848,
    lng: 77.658,
    segmentId: "seg-b2",
    direction: "Southbound",
    kmMarker: 30,
  },
  {
    id: "wp-km36",
    label: "KM 36 South Interchange",
    sublabel: "Zone C · Southbound",
    lat: 27.801,
    lng: 77.694,
    segmentId: "seg-c1",
    direction: "Southbound",
    kmMarker: 36,
  },
  {
    id: "wp-km46",
    label: "NH-XX South Toll Exit (KM 46)",
    sublabel: "Zone C · Southbound Terminus",
    lat: 27.74,
    lng: 77.74,
    segmentId: "seg-c2",
    direction: "Southbound",
    kmMarker: 46,
  },
];

export function getDemoOrgAndHighway(): {
  organization: Organization;
  highway: Highway;
} {
  return { organization: DEMO_ORGANIZATION, highway: DEMO_HIGHWAY };
}

export function getDemoZonesList(): Zone[] {
  return DEMO_ZONES;
}

export function withOppositeCarriagewaySegments(baseSegments?: RoadSegment[]): RoadSegment[] {
  const base = baseSegments && baseSegments.length > 0 ? baseSegments : DEMO_SEGMENTS;
  const ids = new Set(base.map((s) => s.id));
  return [...base, ...NORTHBOUND_CORRIDOR_SEGMENTS.filter((s) => !ids.has(s.id))];
}

export function withOppositeDemoCameras(baseCameras?: Camera[]): Camera[] {
  const base = baseCameras && baseCameras.length > 0 ? baseCameras : DEMO_CAMERAS;
  const ids = new Set(base.map((c) => c.id));
  return [...base, ...OPPOSITE_DEMO_CAMERAS.filter((c) => !ids.has(c.id))];
}

export function findCorridorGraphPath(
  originSegmentId: string,
  destSegmentId: string,
  segments: RoadSegment[]
): { coordinates: [number, number][]; segmentIds: string[]; distanceMeters: number } | null {
  const segMap = new Map(segments.map((s) => [s.id, s]));
  if (!segMap.has(originSegmentId) || !segMap.has(destSegmentId)) {
    return null;
  }

  const queue: string[][] = [[originSegmentId]];
  const visited = new Set<string>([originSegmentId]);
  let found: string[] | null = null;

  while (queue.length > 0) {
    const path = queue.shift()!;
    const tail = path[path.length - 1];
    if (tail === destSegmentId) {
      found = path;
      break;
    }
    const seg = segMap.get(tail);
    for (const nextId of seg?.downstreamSegmentIds ?? []) {
      if (!visited.has(nextId) && segMap.has(nextId)) {
        visited.add(nextId);
        queue.push([...path, nextId]);
      }
    }
  }

  if (!found) return null;

  const coordinates: [number, number][] = [];
  let distanceMeters = 0;
  for (const id of found) {
    const seg = segMap.get(id)!;
    for (const [lat, lng] of seg.coordinates) {
      const prev = coordinates[coordinates.length - 1];
      if (!prev || prev[0] !== lat || prev[1] !== lng) {
        if (prev) {
          distanceMeters += haversineKm(prev[0], prev[1], lat, lng) * 1000;
        }
        coordinates.push([lat, lng]);
      }
    }
  }

  return {
    coordinates,
    segmentIds: found,
    distanceMeters: Math.round(distanceMeters),
  };
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(lat2 - lat1);
  const dLng = rad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
