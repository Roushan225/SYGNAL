import { NextResponse } from "next/server";
import type { RouteWeatherCheckpoint, RouteWeatherSummary } from "@/lib/ahead/map-provider";

interface OpenMeteoCurrent {
  time?: string;
  temperature_2m?: number;
  relative_humidity_2m?: number;
  weather_code?: number;
  visibility?: number;
  precipitation?: number;
  wind_speed_10m?: number;
}

interface OpenMeteoResult {
  current?: OpenMeteoCurrent;
}

interface RequestPoint {
  lat: number;
  lng: number;
  label?: string;
  distanceAheadMeters?: number;
}

const CACHE_TTL_MS = 120_000; // 2 minutes
const weatherCache = new Map<string, { expiresAt: number; payload: RouteWeatherSummary }>();

const SEVERITY_RANK: Record<RouteWeatherCheckpoint["severity"], number> = {
  none: 0,
  advisory: 1,
  warning: 2,
  high: 3,
};

function describeWmoCode(code: number | null): string {
  if (code === null) return "Unknown";
  if (code === 0) return "Clear sky";
  if (code === 1) return "Mainly clear";
  if (code === 2) return "Partly cloudy";
  if (code === 3) return "Overcast";
  if (code === 45) return "Fog";
  if (code === 48) return "Freezing fog";
  if (code >= 51 && code <= 55) return "Drizzle";
  if (code === 56 || code === 57) return "Freezing drizzle";
  if (code === 61) return "Light rain";
  if (code === 63) return "Moderate rain";
  if (code === 65) return "Heavy rain";
  if (code === 66 || code === 67) return "Freezing rain";
  if (code >= 71 && code <= 77) return "Snow / sleet";
  if (code === 80 || code === 81) return "Rain showers";
  if (code === 82) return "Heavy rain showers";
  if (code >= 85 && code <= 86) return "Snow showers";
  if (code === 95) return "Thunderstorm";
  if (code === 96 || code === 99) return "Thunderstorm with hail";
  return `Weather code ${code}`;
}

function evaluateHazard(
  label: string,
  cur: OpenMeteoCurrent | undefined
): Pick<
  RouteWeatherCheckpoint,
  "conditionLabel" | "fogDetected" | "severity" | "headline" | "recommendedAction"
> {
  const code = typeof cur?.weather_code === "number" ? cur.weather_code : null;
  const vis = typeof cur?.visibility === "number" ? Math.round(cur.visibility) : null;
  const humidity = typeof cur?.relative_humidity_2m === "number" ? cur.relative_humidity_2m : null;
  const precip = typeof cur?.precipitation === "number" ? cur.precipitation : null;
  const conditionLabel = describeWmoCode(code);

  const isFogCode = code === 45 || code === 48;
  const isStormCode = code !== null && [65, 67, 82, 95, 96, 99].includes(code);

  // Dense fog / severe visibility drop (< 200 m)
  if (vis !== null && vis < 200) {
    return {
      conditionLabel,
      fogDetected: true,
      severity: "high",
      headline: `Dense fog / severe low visibility (${vis} m) — ${label}`,
      recommendedAction:
        "Slow down immediately, switch on fog/low-beam lights and hazard lights if crawling, and double your stopping distance.",
    };
  }

  // Fog reported or low visibility (< 1000 m)
  if (isFogCode || (vis !== null && vis < 1000)) {
    const visText = vis !== null ? `${vis} m visibility` : "fog reported";
    return {
      conditionLabel,
      fogDetected: true,
      severity: "warning",
      headline: `Fog ahead (${visText}) — ${label}`,
      recommendedAction:
        "Reduce speed, use low-beam/fog lights (avoid high beams), and keep extra following distance.",
    };
  }

  // Severe rain / thunderstorm
  if (isStormCode || (precip !== null && precip >= 4)) {
    return {
      conditionLabel,
      fogDetected: false,
      severity: isStormCode ? "warning" : "advisory",
      headline: `${conditionLabel} on route — ${label}`,
      recommendedAction:
        "Slow down for wet surfaces and reduced braking grip. Watch for standing water and poor visibility.",
    };
  }

  // Mist / haze / elevated fog risk (visibility < 2.5 km, or humid + < 4 km)
  if ((vis !== null && vis < 2500) || (humidity !== null && humidity >= 92 && vis !== null && vis < 4000)) {
    const visKm = (vis / 1000).toFixed(1);
    return {
      conditionLabel,
      fogDetected: humidity !== null && humidity >= 90,
      severity: "advisory",
      headline: `Reduced visibility (${visKm} km) — ${label}`,
      recommendedAction:
        "Stay alert for patchy mist or fog ahead. Switch on low-beam headlights and ease off speed.",
    };
  }

  return {
    conditionLabel,
    fogDetected: false,
    severity: "none",
    headline: null,
    recommendedAction: null,
  };
}

function isValidLatLng(p: RequestPoint): boolean {
  return (
    Number.isFinite(p.lat) &&
    Number.isFinite(p.lng) &&
    p.lat >= -90 &&
    p.lat <= 90 &&
    p.lng >= -180 &&
    p.lng <= 180
  );
}

async function fetchRouteWeather(points: RequestPoint[]): Promise<RouteWeatherSummary> {
  const sanitized = points.filter(isValidLatLng).slice(0, 5);
  if (sanitized.length === 0) {
    return {
      source: "Open-Meteo (Live)",
      fetchedAt: new Date().toISOString(),
      cached: false,
      checkpoints: [],
      worstCheckpoint: null,
      hasActiveAlert: false,
    };
  }

  const cacheKey = sanitized
    .map((p) => `${p.lat.toFixed(2)},${p.lng.toFixed(2)}`)
    .join("|");
  const now = Date.now();
  const cached = weatherCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return {
      ...cached.payload,
      cached: true,
      checkpoints: cached.payload.checkpoints.map((cp, idx) => ({
        ...cp,
        label: sanitized[idx]?.label ?? cp.label,
        distanceAheadMeters: Math.round(sanitized[idx]?.distanceAheadMeters ?? cp.distanceAheadMeters),
      })),
    };
  }

  const lats = sanitized.map((p) => p.lat.toFixed(4)).join(",");
  const lngs = sanitized.map((p) => p.lng.toFixed(4)).join(",");
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lngs}&current=temperature_2m,relative_humidity_2m,weather_code,visibility,precipitation,wind_speed_10m&timezone=Asia%2FKolkata`;

  const res = await fetch(url, {
    cache: "no-store",
    headers: { "User-Agent": "SYGNAL-Driver-Nav/1.0" },
  });
  if (!res.ok) {
    throw new Error(`Open-Meteo HTTP ${res.status}`);
  }

  const raw = (await res.json()) as OpenMeteoResult | OpenMeteoResult[];
  const list = Array.isArray(raw) ? raw : [raw];

  const checkpoints: RouteWeatherCheckpoint[] = sanitized.map((p, idx) => {
    const cur = list[idx]?.current;
    const label = p.label?.trim() || (idx === 0 ? "Current location" : `Route point ${idx + 1}`);
    const evalRes = evaluateHazard(label, cur);
    return {
      label,
      lat: p.lat,
      lng: p.lng,
      distanceAheadMeters: Math.round(p.distanceAheadMeters ?? 0),
      observedAt: cur?.time ?? null,
      temperatureC: typeof cur?.temperature_2m === "number" ? cur.temperature_2m : null,
      humidityPct: typeof cur?.relative_humidity_2m === "number" ? cur.relative_humidity_2m : null,
      visibilityMeters: typeof cur?.visibility === "number" ? Math.round(cur.visibility) : null,
      windSpeedKmh: typeof cur?.wind_speed_10m === "number" ? cur.wind_speed_10m : null,
      precipitationMm: typeof cur?.precipitation === "number" ? cur.precipitation : null,
      weatherCode: typeof cur?.weather_code === "number" ? cur.weather_code : null,
      ...evalRes,
    };
  });

  let worstCheckpoint: RouteWeatherCheckpoint | null = null;
  for (const cp of checkpoints) {
    if (
      !worstCheckpoint ||
      SEVERITY_RANK[cp.severity] > SEVERITY_RANK[worstCheckpoint.severity] ||
      (SEVERITY_RANK[cp.severity] === SEVERITY_RANK[worstCheckpoint.severity] &&
        (cp.visibilityMeters ?? Infinity) < (worstCheckpoint.visibilityMeters ?? Infinity))
    ) {
      worstCheckpoint = cp;
    }
  }

  const summary: RouteWeatherSummary = {
    source: "Open-Meteo (Live)",
    fetchedAt: new Date().toISOString(),
    cached: false,
    checkpoints,
    worstCheckpoint,
    hasActiveAlert: Boolean(worstCheckpoint && worstCheckpoint.severity !== "none"),
  };

  weatherCache.set(cacheKey, { expiresAt: now + CACHE_TTL_MS, payload: summary });
  // Keep cache bounded
  if (weatherCache.size > 100) {
    const firstKey = weatherCache.keys().next().value;
    if (firstKey) weatherCache.delete(firstKey);
  }

  return summary;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const lat = Number(url.searchParams.get("lat"));
  const lng = Number(url.searchParams.get("lng"));
  const label = url.searchParams.get("label") ?? "Current location";

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return NextResponse.json({ error: "Valid lat and lng query params required." }, { status: 400 });
  }

  try {
    const summary = await fetchRouteWeather([{ lat, lng, label, distanceAheadMeters: 0 }]);
    return NextResponse.json(summary);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to fetch live weather." },
      { status: 502 }
    );
  }
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { points?: RequestPoint[] };
  const points = Array.isArray(body.points) ? body.points : [];
  if (points.length === 0) {
    return NextResponse.json({ error: "Provide at least one coordinate in points." }, { status: 400 });
  }

  try {
    const summary = await fetchRouteWeather(points);
    return NextResponse.json(summary);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to fetch live weather." },
      { status: 502 }
    );
  }
}
