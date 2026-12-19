import { NextResponse } from "next/server";
import type { SafeStop, SafeStopCategory, SafeStopsResponse } from "@/lib/ahead/map-provider";

const CACHE_TTL_MS = 120_000;
const stopsCache = new Map<string, { expiresAt: number; payload: SafeStopsResponse }>();

const DEMO_CORRIDOR_SAFE_STOPS: Array<Omit<SafeStop, "distanceMeters">> = [
  {
    id: "sim-stop-km18",
    name: "KM 18 Overpass Plaza & Parking",
    subtitle: "Zone A · Lit pull-off bay (Demo)",
    category: "parking",
    lat: 27.946,
    lng: 77.5815,
    isSimulated: true,
  },
  {
    id: "sim-stop-km22",
    name: "KM 22 Fuel Station & Rest Bay",
    subtitle: "Zone B entry · Safe stop before fog basin (Demo)",
    category: "fuel",
    lat: 27.918,
    lng: 77.601,
    isSimulated: true,
  },
  {
    id: "sim-stop-km27",
    name: "KM 27 Emergency Police Post & Medical Bay",
    subtitle: "Zone B · Highway patrol & first aid (Demo)",
    category: "police",
    lat: 27.873,
    lng: 77.638,
    isSimulated: true,
  },
  {
    id: "sim-stop-km34",
    name: "KM 34 Highway Service Plaza",
    subtitle: "Zone C entry · Fuel, restrooms & parking (Demo)",
    category: "rest_area",
    lat: 27.819,
    lng: 77.679,
    isSimulated: true,
  },
  {
    id: "sim-stop-km42",
    name: "KM 42 South Toll Hospital & Rest Stop",
    subtitle: "Zone C · Emergency care & safe bay (Demo)",
    category: "hospital",
    lat: 27.768,
    lng: 77.717,
    isSimulated: true,
  },
];

function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6_371_000;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(lat2 - lat1);
  const dLng = rad(lng2 - lng1);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function defaultLabel(category: SafeStopCategory): string {
  switch (category) {
    case "fuel":
      return "Fuel station";
    case "hospital":
      return "Hospital / medical";
    case "parking":
      return "Parking area";
    case "police":
      return "Police station";
    case "rest_area":
      return "Highway rest area";
  }
}

interface NominatimRow {
  place_id: number;
  name?: string;
  display_name: string;
  lat: string;
  lon: string;
}

async function queryNominatimCategory(
  category: SafeStopCategory,
  lat: number,
  lng: number,
  radiusDeg: number
): Promise<SafeStop[]> {
  const viewbox = `${(lng - radiusDeg).toFixed(4)},${(lat + radiusDeg).toFixed(4)},${(
    lng + radiusDeg
  ).toFixed(4)},${(lat - radiusDeg).toFixed(4)}`;
  const q = category === "rest_area" ? "rest area" : category;
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=in&limit=2&addressdetails=0&q=${encodeURIComponent(
    q
  )}&viewbox=${viewbox}&bounded=1`;

  try {
    const res = await fetch(url, {
      cache: "no-store",
      headers: { "User-Agent": "SYGNAL-Highway-Monitor/1.0" },
      signal: AbortSignal.timeout(6500),
    });
    if (!res.ok) return [];
    const rows = (await res.json()) as NominatimRow[];
    return rows
      .filter((r) => Number.isFinite(Number(r.lat)) && Number.isFinite(Number(r.lon)))
      .map((r) => {
        const sLat = Number(r.lat);
        const sLng = Number(r.lon);
        const parts = r.display_name.split(",");
        const name = (r.name || parts[0] || defaultLabel(category)).trim();
        const subtitle = parts.slice(1, 3).join(",").trim() || defaultLabel(category);
        return {
          id: `osm-${category}-${r.place_id}`,
          name,
          subtitle,
          category,
          lat: sLat,
          lng: sLng,
          distanceMeters: Math.round(haversineMeters(lat, lng, sLat, sLng)),
          isSimulated: false,
        };
      });
  } catch {
    return [];
  }
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const lat = Number(url.searchParams.get("lat"));
  const lng = Number(url.searchParams.get("lng"));
  const demo = url.searchParams.get("demo") === "true";
  const radiusMeters = Math.min(12_000, Math.max(1_000, Number(url.searchParams.get("radiusMeters")) || 5_000));

  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return NextResponse.json({ error: "Valid lat and lng parameters required." }, { status: 400 });
  }

  if (demo) {
    const stops: SafeStop[] = DEMO_CORRIDOR_SAFE_STOPS.map((s) => ({
      ...s,
      distanceMeters: Math.round(haversineMeters(lat, lng, s.lat, s.lng)),
    })).sort((a, b) => a.distanceMeters - b.distanceMeters);

    return NextResponse.json({
      source: "NH-XX Demo Safe Bays (Simulated)",
      isSimulated: true,
      fetchedAt: new Date().toISOString(),
      cached: false,
      stops,
    } satisfies SafeStopsResponse);
  }

  const cacheKey = `${lat.toFixed(2)},${lng.toFixed(2)},${Math.round(radiusMeters / 1000)}`;
  const now = Date.now();
  const cached = stopsCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return NextResponse.json({
      ...cached.payload,
      cached: true,
      stops: cached.payload.stops
        .map((s) => ({
          ...s,
          distanceMeters: Math.round(haversineMeters(lat, lng, s.lat, s.lng)),
        }))
        .sort((a, b) => a.distanceMeters - b.distanceMeters),
    } satisfies SafeStopsResponse);
  }

  const radiusDeg = radiusMeters / 111_000;
  const results = await Promise.all([
    queryNominatimCategory("fuel", lat, lng, radiusDeg),
    queryNominatimCategory("parking", lat, lng, radiusDeg),
    queryNominatimCategory("hospital", lat, lng, radiusDeg),
    queryNominatimCategory("police", lat, lng, radiusDeg),
  ]);

  const seen = new Set<string>();
  const stops: SafeStop[] = [];
  for (const group of results) {
    for (const s of group) {
      const dedupeKey = `${s.name.toLowerCase()}|${s.lat.toFixed(3)},${s.lng.toFixed(3)}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      stops.push(s);
    }
  }

  stops.sort((a, b) => a.distanceMeters - b.distanceMeters);
  const topStops = stops.slice(0, 6);

  const payload: SafeStopsResponse = {
    source: "OpenStreetMap Nominatim (Live)",
    isSimulated: false,
    fetchedAt: new Date().toISOString(),
    cached: false,
    stops: topStops,
  };

  if (topStops.length > 0) {
    stopsCache.set(cacheKey, { expiresAt: now + CACHE_TTL_MS, payload });
    if (stopsCache.size > 100) {
      const firstKey = stopsCache.keys().next().value;
      if (firstKey) stopsCache.delete(firstKey);
    }
  }

  return NextResponse.json(payload);
}
