import type { SafeStop } from "./map-provider";
import { CORRIDOR_DEMO_WAYPOINTS } from "./topology";
import type { GeoCoord } from "./types";

/** The made-up road on the driver map: NH-XX Southbound, km 10 to 46. */
const ROAD_LABEL = /NH-XX km (\d+(?:\.\d+)?) Southbound/i;
const SEGMENTS = [
  { to: 16, segmentId: "seg-a1", zoneId: "zone-a" },
  { to: 22, segmentId: "seg-a2", zoneId: "zone-a" },
  { to: 28, segmentId: "seg-b1", zoneId: "zone-b" },
  { to: 34, segmentId: "seg-b2", zoneId: "zone-b" },
  { to: 40, segmentId: "seg-c1", zoneId: "zone-c" },
  { to: 46, segmentId: "seg-c2", zoneId: "zone-c" },
];

export const DEMO_SAFE_STOPS: Array<Omit<SafeStop, "distanceMeters"> & { km: number }> = [
  {
    id: "sim-stop-km18",
    km: 18,
    name: "KM 18 Overpass Plaza & Parking",
    subtitle: "Zone A · Lit pull-off bay (Demo)",
    category: "parking",
    lat: 27.946,
    lng: 77.5815,
    isSimulated: true,
  },
  {
    id: "sim-stop-km22",
    km: 22,
    name: "KM 22 Fuel Station & Rest Bay",
    subtitle: "Zone B entry · Safe stop before fog basin (Demo)",
    category: "fuel",
    lat: 27.918,
    lng: 77.601,
    isSimulated: true,
  },
  {
    id: "sim-stop-km27",
    km: 27,
    name: "KM 27 Emergency Police Post & Medical Bay",
    subtitle: "Zone B · Highway patrol & first aid (Demo)",
    category: "police",
    lat: 27.873,
    lng: 77.638,
    isSimulated: true,
  },
  {
    id: "sim-stop-km34",
    km: 34,
    name: "KM 34 Highway Service Plaza",
    subtitle: "Zone C entry · Fuel, restrooms & parking (Demo)",
    category: "rest_area",
    lat: 27.819,
    lng: 77.679,
    isSimulated: true,
  },
  {
    id: "sim-stop-km42",
    km: 42,
    name: "KM 42 South Toll Hospital & Rest Stop",
    subtitle: "Zone C · Emergency care & safe bay (Demo)",
    category: "hospital",
    lat: 27.768,
    lng: 77.717,
    isSimulated: true,
  },
];

/** Where a kilometre of the demo road is on the map. */
export function pointAtKm(km: number): GeoCoord {
  const points = CORRIDOR_DEMO_WAYPOINTS;
  const next = Math.max(1, points.findIndex((p) => p.kmMarker >= km));
  const [a, b] = [points[next - 1], points[next]];
  const f = (km - a.kmMarker) / (b.kmMarker - a.kmMarker);
  return { lat: a.lat + (b.lat - a.lat) * f, lng: a.lng + (b.lng - a.lng) * f };
}

/** The road between two kilometres, following its bends. */
export function roadBetween(fromKm: number, toKm: number): GeoCoord[] {
  const bends = CORRIDOR_DEMO_WAYPOINTS.map((p) => p.kmMarker).filter((km) => km > fromKm && km < toKm);
  return [fromKm, ...bends, toKm].map(pointAtKm);
}

/** Reads the place out of an accident's road label or title. Null when it is not on the demo road. */
export function placeOnDemoRoad(label: string) {
  const km = Number(ROAD_LABEL.exec(label)?.[1]);
  if (!(km >= 10 && km <= 46)) return null;
  const { segmentId, zoneId } = SEGMENTS.find((s) => km <= s.to)!;
  return { km, segmentId, zoneId, ...pointAtKm(km) };
}

/** The last place to pull over before the accident, leaving at least a kilometre to it. */
export const safeStopBefore = (km: number) => DEMO_SAFE_STOPS.filter((s) => s.km <= km - 1).at(-1) ?? null;

/** The closest police post to an accident on the demo road, and how far it is. */
export function nearestPolice(km: number) {
  const posts = DEMO_SAFE_STOPS.filter((s) => s.category === "police").sort((a, b) => Math.abs(a.km - km) - Math.abs(b.km - km));
  return posts[0] ? { name: posts[0].name, km: Math.round(Math.abs(posts[0].km - km) * 10) / 10 } : null;
}
