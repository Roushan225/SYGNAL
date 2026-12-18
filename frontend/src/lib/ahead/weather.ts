import fs from "node:fs/promises";
import path from "node:path";
import { DEMO_CAMERAS, DEMO_ZONES } from "@/data/ahead-seed";
import type { CustomZoneRecord, WeatherObservation } from "@/lib/ahead/types";
import { safeId, STORAGE_ROOT } from "@/lib/ahead/video-storage";

const WEATHER_DIR = path.join(STORAGE_ROOT, "weather");
const CUSTOM_ZONES_DIR = path.join(STORAGE_ROOT, "custom-zones");

export function getWeatherTtlSeconds(): number {
  const parsed = Number(process.env.AHEAD_WEATHER_TTL_SEC);
  return Number.isFinite(parsed) && parsed >= 30 ? parsed : 300;
}

export function calculatePolygonCentroid(
  polygon: [number, number][]
): [number, number] {
  if (!polygon || polygon.length === 0) {
    return [27.865, 77.645];
  }
  let latSum = 0;
  let lngSum = 0;
  for (const [lat, lng] of polygon) {
    latSum += lat;
    lngSum += lng;
  }
  return [
    Number((latSum / polygon.length).toFixed(6)),
    Number((lngSum / polygon.length).toFixed(6)),
  ];
}

export function isPointInPolygon(
  point: [number, number],
  polygon: [number, number][]
): boolean {
  if (polygon.length < 3) return false;
  const [x, y] = point;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i];
    const [xj, yj] = polygon[j];
    const intersect =
      yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function findCamerasInPolygon(polygon: [number, number][]): string[] {
  return DEMO_CAMERAS.filter((c) => isPointInPolygon([c.lat, c.lng], polygon)).map(
    (c) => c.id
  );
}

export async function readCustomZones(): Promise<CustomZoneRecord[]> {
  try {
    const files = await fs.readdir(CUSTOM_ZONES_DIR);
    const out: CustomZoneRecord[] = [];
    for (const f of files) {
      if (!f.endsWith(".json")) continue;
      const raw = await fs.readFile(path.join(CUSTOM_ZONES_DIR, f), "utf8");
      out.push(JSON.parse(raw) as CustomZoneRecord);
    }
    return out;
  } catch {
    return [];
  }
}

export async function saveCustomZone(zone: CustomZoneRecord): Promise<void> {
  await fs.mkdir(CUSTOM_ZONES_DIR, { recursive: true });
  await fs.writeFile(
    path.join(CUSTOM_ZONES_DIR, `${safeId(zone.id)}.json`),
    JSON.stringify(zone, null, 2),
    "utf8"
  );
}

export async function getZoneByIdOrCustom(zoneId: string) {
  const seed = DEMO_ZONES.find((z) => z.id === zoneId);
  if (seed) return seed;
  const customs = await readCustomZones();
  return customs.find((z) => z.id === zoneId) ?? null;
}

async function readCachedWeather(
  zoneId: string
): Promise<WeatherObservation | null> {
  try {
    const raw = await fs.readFile(
      path.join(WEATHER_DIR, `${safeId(zoneId)}.json`),
      "utf8"
    );
    return JSON.parse(raw) as WeatherObservation;
  } catch {
    return null;
  }
}

async function writeCachedWeather(obs: WeatherObservation): Promise<void> {
  await fs.mkdir(WEATHER_DIR, { recursive: true });
  await fs.writeFile(
    path.join(WEATHER_DIR, `${safeId(obs.zoneId)}.json`),
    JSON.stringify(obs, null, 2),
    "utf8"
  );
}

export async function getZoneWeather(
  zoneId: string,
  options?: { forceRefresh?: boolean }
): Promise<WeatherObservation | null> {
  const zone = await getZoneByIdOrCustom(zoneId);
  if (!zone) return null;

  const centroid = calculatePolygonCentroid(zone.polygon);
  const ttlSeconds = getWeatherTtlSeconds();
  const cached = await readCachedWeather(zoneId);

  if (cached && !options?.forceRefresh) {
    const ageMs = Date.now() - new Date(cached.fetchedAt).getTime();
    if (Number.isFinite(ageMs) && ageMs <= ttlSeconds * 1000) {
      return { ...cached, isStale: false, ttlSeconds };
    }
  }

  const apiKey = process.env.OPENWEATHER_API_KEY?.trim();
  if (!apiKey) {
    if (cached) {
      return {
        ...cached,
        status: "stale",
        isStale: true,
        error: "OPENWEATHER_API_KEY is not configured; showing last cached observation.",
      };
    }
    return {
      zoneId,
      centroid,
      status: "unconfigured",
      isStale: true,
      source: "OpenWeather API (unconfigured)",
      observedAt: null,
      fetchedAt: new Date().toISOString(),
      ttlSeconds,
      temperatureC: null,
      humidityPct: null,
      visibilityMeters: null,
      windSpeedMs: null,
      windDirectionDeg: null,
      rainfallMm1h: null,
      weatherCondition: null,
      weatherDescription: null,
      fogMistReported: false,
      forecastSummary: null,
      error:
        "OPENWEATHER_API_KEY is not set in frontend/.env.local. No weather data is fabricated.",
    };
  }

  try {
    const url = `https://api.openweathermap.org/data/2.5/weather?lat=${centroid[0]}&lon=${centroid[1]}&units=metric&appid=${encodeURIComponent(
      apiKey
    )}`;
    const forecastUrl = `https://api.openweathermap.org/data/2.5/forecast?lat=${centroid[0]}&lon=${centroid[1]}&cnt=4&units=metric&appid=${encodeURIComponent(
      apiKey
    )}`;
    const [res, forecastRes] = await Promise.all([
      fetch(url, { cache: "no-store" }),
      fetch(forecastUrl, { cache: "no-store" }).catch(() => null),
    ]);
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`OpenWeather HTTP ${res.status}: ${errText.slice(0, 120)}`);
    }

    const payload = (await res.json()) as {
      dt?: number;
      visibility?: number;
      main?: { temp?: number; humidity?: number };
      wind?: { speed?: number; deg?: number };
      rain?: { "1h"?: number };
      weather?: Array<{ main?: string; description?: string }>;
    };

    let forecastSummary: string | null = null;
    if (forecastRes && forecastRes.ok) {
      const fPayload = (await forecastRes.json()) as {
        list?: Array<{
          dt?: number;
          visibility?: number;
          weather?: Array<{ main?: string; description?: string }>;
        }>;
      };
      const slots = fPayload.list ?? [];
      if (slots.length > 0) {
        const minVis = Math.min(
          ...slots.map((s) => (typeof s.visibility === "number" ? s.visibility : 10000))
        );
        const conds = Array.from(
          new Set(
            slots
              .map((s) => s.weather?.[0]?.description)
              .filter((x): x is string => Boolean(x))
          )
        );
        forecastSummary = `Next ~12h: ${conds.join(", ") || "no significant change"}; min forecast visibility ${minVis} m.`;
      }
    }

    const wMain = (payload.weather?.[0]?.main ?? "").toLowerCase();
    const wDesc = (payload.weather?.[0]?.description ?? "").toLowerCase();
    const fogMistReported =
      wMain.includes("fog") ||
      wMain.includes("mist") ||
      wMain.includes("haze") ||
      wDesc.includes("fog") ||
      wDesc.includes("mist");

    const obs: WeatherObservation = {
      zoneId,
      centroid,
      status: "ok",
      isStale: false,
      source: "OpenWeather Current + 12h Forecast API",
      observedAt: payload.dt
        ? new Date(payload.dt * 1000).toISOString()
        : new Date().toISOString(),
      fetchedAt: new Date().toISOString(),
      ttlSeconds,
      temperatureC:
        typeof payload.main?.temp === "number" ? payload.main.temp : null,
      humidityPct:
        typeof payload.main?.humidity === "number" ? payload.main.humidity : null,
      visibilityMeters:
        typeof payload.visibility === "number" ? payload.visibility : null,
      windSpeedMs:
        typeof payload.wind?.speed === "number" ? payload.wind.speed : null,
      windDirectionDeg:
        typeof payload.wind?.deg === "number" ? payload.wind.deg : null,
      rainfallMm1h:
        typeof payload.rain?.["1h"] === "number" ? payload.rain["1h"] : 0,
      weatherCondition: payload.weather?.[0]?.main ?? null,
      weatherDescription: payload.weather?.[0]?.description ?? null,
      fogMistReported,
      forecastSummary,
      error: null,
    };

    await writeCachedWeather(obs);
    return obs;
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "OpenWeather request failed.";
    if (cached) {
      return {
        ...cached,
        status: "stale",
        isStale: true,
        error: `Refresh failed (${message}); displaying stale cached observation.`,
      };
    }
    return {
      zoneId,
      centroid,
      status: "unavailable",
      isStale: true,
      source: "OpenWeather Current Weather API",
      observedAt: null,
      fetchedAt: new Date().toISOString(),
      ttlSeconds,
      temperatureC: null,
      humidityPct: null,
      visibilityMeters: null,
      windSpeedMs: null,
      windDirectionDeg: null,
      rainfallMm1h: null,
      weatherCondition: null,
      weatherDescription: null,
      fogMistReported: false,
      forecastSummary: null,
      error: message,
    };
  }
}
