"use client";

import { useEffect, useMemo, useState } from "react";
import { formatIstTimestamp } from "@/lib/ahead/format";
import type { GroqWeatherAnalysis } from "@/lib/ahead/groq-weather";
import type { WeatherObservation, Zone } from "@/lib/ahead/types";

interface WeatherIntelligenceClientProps {
  zones: Zone[];
  initialZoneId: string;
}

interface HourlyPoint {
  time: string;
  label: string;
  tempC: number;
  humidityPct: number;
  visibilityM: number;
  windKmh: number;
  precipMm: number;
  code: number;
}

function formatWindDir(deg: number | null): string {
  if (deg === null) return "—";
  const dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  return `${dirs[Math.round(deg / 45) % 8]} (${deg}°)`;
}

function wmoShort(code: number): string {
  if (code === 0) return "Clear";
  if (code === 1) return "Mainly clear";
  if (code === 2) return "Partly cloudy";
  if (code === 3) return "Overcast";
  if (code === 45 || code === 48) return "Fog";
  if (code >= 51 && code <= 57) return "Drizzle";
  if (code >= 61 && code <= 67) return "Rain";
  if (code >= 80 && code <= 82) return "Showers";
  if (code >= 95) return "Storm";
  return "Cloudy";
}

function riskBadgeStyle(level: GroqWeatherAnalysis["riskLevel"]): string {
  switch (level) {
    case "CRITICAL":
      return "border-[#ef1200]/70 bg-[#ef1200]/25 text-[#ffd1cc]";
    case "HIGH":
      return "border-[#ff5a36]/60 bg-[#ff5a36]/20 text-[#ffd8cc]";
    case "MODERATE":
      return "border-[#f2c483]/60 bg-[#f2c483]/18 text-[#fae5c4]";
    default:
      return "border-[#4ade80]/55 bg-[#4ade80]/15 text-[#c7f9d9]";
  }
}

function riskMeterIndex(level: GroqWeatherAnalysis["riskLevel"]): number {
  switch (level) {
    case "CRITICAL":
      return 3;
    case "HIGH":
      return 2;
    case "MODERATE":
      return 1;
    default:
      return 0;
  }
}

function visibilityTheme(visM: number | null): {
  stroke: string;
  text: string;
  label: string;
  cardBg: string;
  border: string;
} {
  if (visM !== null && visM < 1000) {
    return {
      stroke: "#ef1200",
      text: "text-[#ff6b61]",
      label: "Dense fog alert",
      cardBg: "from-[#450a0a]/65 via-[#180c0d] to-[#0d0f12]",
      border: "border-[#ef1200]/55",
    };
  }
  if (visM !== null && visM < 3000) {
    return {
      stroke: "#ff7a45",
      text: "text-[#f2c483]",
      label: "Reduced sightline",
      cardBg: "from-[#431407]/55 via-[#18100d] to-[#0d0f12]",
      border: "border-[#ff7a45]/45",
    };
  }
  return {
    stroke: "#4ade80",
    text: "text-[#4ade80]",
    label: "Cleared · good sight",
    cardBg: "from-[#0d2418]/75 via-[#0f1613] to-[#0d0f12]",
    border: "border-[#4ade80]/40",
  };
}

function formatHourLabel(iso: string): string {
  const part = iso.split("T")[1] ?? "";
  return part.slice(0, 5) || iso;
}

export default function WeatherIntelligenceClient({
  zones,
  initialZoneId,
}: WeatherIntelligenceClientProps) {
  const [zoneId, setZoneId] = useState(initialZoneId);
  const [weather, setWeather] = useState<WeatherObservation | null>(null);
  const [analysis, setAnalysis] = useState<GroqWeatherAnalysis | null>(null);
  const [hourly, setHourly] = useState<HourlyPoint[]>([]);
  const [hoverVisIdx, setHoverVisIdx] = useState<number | null>(null);
  const [hoverTempIdx, setHoverTempIdx] = useState<number | null>(null);
  const [loadingWeather, setLoadingWeather] = useState(false);
  const [runningGroq, setRunningGroq] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedZone = zones.find((z) => z.id === zoneId) ?? zones[0];

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch(`/api/ahead/weather/${encodeURIComponent(zoneId)}`).then((r) =>
        r.ok ? r.json() : null
      ),
      fetch(`/api/ahead/weather/${encodeURIComponent(zoneId)}/analyze`).then((r) =>
        r.ok ? r.json() : null
      ),
    ])
      .then(
        ([wData, aData]: [
          { weather?: WeatherObservation } | null,
          { analysis?: GroqWeatherAnalysis | null } | null,
        ]) => {
          if (!active) return;
          setError(null);
          setWeather(wData?.weather ?? null);
          setAnalysis(aData?.analysis ?? null);
        }
      )
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [zoneId]);

  const centroidLat = weather?.centroid?.[0] ?? null;
  const centroidLng = weather?.centroid?.[1] ?? null;

  useEffect(() => {
    if (centroidLat === null || centroidLng === null) return;
    let active = true;
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${centroidLat.toFixed(
      4
    )}&longitude=${centroidLng.toFixed(
      4
    )}&hourly=temperature_2m,relative_humidity_2m,visibility,precipitation,wind_speed_10m,weather_code&forecast_hours=12&timezone=Asia%2FKolkata`;

    fetch(url)
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (
          d: {
            hourly?: {
              time?: string[];
              temperature_2m?: number[];
              relative_humidity_2m?: number[];
              visibility?: number[];
              precipitation?: number[];
              wind_speed_10m?: number[];
              weather_code?: number[];
            };
          } | null
        ) => {
          if (!active || !d?.hourly?.time?.length) return;
          const h = d.hourly;
          const pts: HourlyPoint[] = h.time!.map((t, i) => ({
            time: t,
            label: formatHourLabel(t),
            tempC: Number(h.temperature_2m?.[i] ?? 0),
            humidityPct: Number(h.relative_humidity_2m?.[i] ?? 0),
            visibilityM: Number(h.visibility?.[i] ?? 10000),
            windKmh: Number(h.wind_speed_10m?.[i] ?? 0),
            precipMm: Number(h.precipitation?.[i] ?? 0),
            code: Number(h.weather_code?.[i] ?? 0),
          }));
          setHourly(pts);
        }
      )
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [centroidLat, centroidLng]);

  async function handleRefreshWeather() {
    setLoadingWeather(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/ahead/weather/${encodeURIComponent(zoneId)}?refresh=1`
      );
      const data = (await res.json()) as {
        weather?: WeatherObservation;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error ?? "Failed to refresh weather.");
        return;
      }
      setWeather(data.weather ?? null);
    } finally {
      setLoadingWeather(false);
    }
  }

  async function handleRunGroqWeatherAnalysis(forceRefresh = false) {
    setRunningGroq(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/ahead/weather/${encodeURIComponent(zoneId)}/analyze`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ forceRefresh }),
        }
      );
      const data = (await res.json()) as {
        weather?: WeatherObservation;
        analysis?: GroqWeatherAnalysis;
        error?: string;
      };
      if (data.weather) setWeather(data.weather);
      if (!res.ok) {
        setError(data.error ?? "Groq weather analysis failed.");
        return;
      }
      setAnalysis(data.analysis ?? null);
    } catch {
      setError("Network error while running Groq weather analysis.");
    } finally {
      setRunningGroq(false);
    }
  }

  const visTheme = visibilityTheme(weather?.visibilityMeters ?? null);
  const visPct =
    weather?.visibilityMeters !== null && weather?.visibilityMeters !== undefined
      ? Math.max(0, Math.min(1, weather.visibilityMeters / 10000))
      : 0;
  const ringCirc = 2 * Math.PI * 26;

  const charts = useMemo(() => {
    if (hourly.length < 2) return null;
    const W = 540;
    const H = 205;
    const padL = 44;
    const padR = 16;
    const padT = 18;
    const padB = 30;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const stepX = plotW / (hourly.length - 1);

    const maxVis = Math.max(10000, ...hourly.map((p) => p.visibilityM));
    const visY = (v: number) => padT + plotH - (Math.max(0, v) / maxVis) * plotH;
    const visPts = hourly.map((p, i) => ({ x: padL + i * stepX, y: visY(p.visibilityM), p }));
    const visLine = visPts
      .map((pt, i) => `${i === 0 ? "M" : "L"}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`)
      .join(" ");
    const visArea = `${visLine} L${visPts[visPts.length - 1].x.toFixed(1)},${(padT + plotH).toFixed(
      1
    )} L${visPts[0].x.toFixed(1)},${(padT + plotH).toFixed(1)} Z`;

    const temps = hourly.map((p) => p.tempC);
    const minT = Math.floor(Math.min(...temps) - 2);
    const maxT = Math.ceil(Math.max(...temps) + 2);
    const spanT = Math.max(4, maxT - minT);
    const tempY = (t: number) => padT + plotH - ((t - minT) / spanT) * plotH;
    const humY = (h: number) => padT + plotH - (Math.max(0, Math.min(100, h)) / 100) * plotH;
    const tempPts = hourly.map((p, i) => ({ x: padL + i * stepX, y: tempY(p.tempC), p }));
    const tempLine = tempPts
      .map((pt, i) => `${i === 0 ? "M" : "L"}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`)
      .join(" ");

    const maxWind = Math.max(10, ...hourly.map((p) => p.windKmh));
    const minVis12 = Math.min(...hourly.map((p) => p.visibilityM));
    const maxTemp12 = Math.max(...temps);
    const minTemp12 = Math.min(...temps);

    return {
      W,
      H,
      padL,
      padR,
      padT,
      padB,
      plotW,
      plotH,
      visY,
      visPts,
      visLine,
      visArea,
      maxVis,
      minVis12,
      minT,
      maxT,
      minTemp12,
      maxTemp12,
      tempPts,
      tempLine,
      humY,
      maxWind,
    };
  }, [hourly]);

  const activeVisPt = hoverVisIdx !== null && charts ? charts.visPts[hoverVisIdx] : null;
  const activeTempPt = hoverTempIdx !== null && charts ? charts.tempPts[hoverTempIdx] : null;

  return (
    <div className="space-y-6 pb-8">
      {/* Hero Header — echoes SYGNAL Road night-highway banner */}
      <header className="relative overflow-hidden rounded-2xl border border-[#ef1200]/25 bg-gradient-to-br from-[#2a0808]/60 via-[#0d0f12] to-[#080a0c] p-6">
        <div className="flex flex-wrap items-end justify-between gap-5">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#ef1200]/50 bg-[#ef1200]/15 px-3 py-0.5 text-[11px] font-bold uppercase tracking-wider text-[#ff7d73]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#ef1200]" />
                Live Highway Weather
              </span>
              <span className="rounded-full border border-white/15 bg-white/[0.05] px-2.5 py-0.5 text-[11px] font-medium text-[#d4d8df]">
                OpenWeather · Open-Meteo · Groq
              </span>
            </div>
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-white">
              Weather Intelligence
            </h1>
            <p className="text-sm text-[#c8cdd6] max-w-2xl">
              Live conditions, 12-hour fog &amp; thermal forecasts, and safety recommendations for{" "}
              <span className="font-semibold text-[#f2c483]">{selectedZone?.name}</span>.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              aria-label="Select highway zone"
              value={zoneId}
              onChange={(e) => setZoneId(e.target.value)}
              className="rounded-full border border-white/20 bg-[#111317] px-4 py-2.5 text-xs font-semibold text-white focus:border-[#ef1200] focus:outline-none"
            >
              {zones.map((z) => (
                <option key={z.id} value={z.id}>
                  {z.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => void handleRefreshWeather()}
              disabled={loadingWeather}
              className="rounded-full border border-white/20 bg-[#15181d] px-4 py-2.5 text-xs font-semibold text-white transition hover:border-[#f2c483]/70 hover:text-[#f2c483] disabled:opacity-50"
            >
              {loadingWeather ? "Refreshing..." : "Refresh weather"}
            </button>
            <button
              type="button"
              onClick={() => void handleRunGroqWeatherAnalysis(true)}
              disabled={runningGroq || !weather || weather.status === "unconfigured"}
              className="rounded-full bg-[#ef1200] px-6 py-2.5 text-xs font-bold tracking-wide text-white shadow-[0_8px_28px_rgba(239,18,0,0.42)] transition hover:bg-[#ff2b1a] disabled:opacity-50"
            >
              {runningGroq ? "Analysing weather..." : "Run Groq Analysis"}
            </button>
          </div>
        </div>
      </header>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-[#ef1200]/55 bg-[#2d0a0a] px-4 py-3 text-sm font-medium text-[#ffd1cc]"
        >
          {error}
        </div>
      )}

      {/* Section 1: High-Contrast Live Metric Cards (Red / Ember / Gold / Patrol Blue / Cleared Green) */}
      <section className="rounded-2xl border border-white/12 bg-[#0b0d10] p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3.5">
          <div className="flex items-center gap-2.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#ef1200]" />
            <h2 className="text-sm font-bold uppercase tracking-wider text-white">
              1. Measured Zone Observations
            </h2>
          </div>
          {weather?.observedAt && (
            <span className="text-xs font-mono text-[#c8cdd6]">
              Observed {formatIstTimestamp(weather.observedAt)} · {weather.source}
            </span>
          )}
        </div>

        {!weather ? (
          <p className="text-sm text-[#c8cdd6]">Loading OpenWeather data...</p>
        ) : weather.status === "unconfigured" || weather.status === "unavailable" ? (
          <div className="rounded-xl border border-[#f2c483]/45 bg-[#291f10] p-4 text-sm text-[#fae5c4]">
            <strong>Weather unavailable:</strong> {weather.error}
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {/* Temperature — Crimson Ember + Headlight Gold */}
            <div className="rounded-xl border border-[#ff5a36]/40 bg-gradient-to-br from-[#3b110d]/70 via-[#161010] to-[#0d0f12] p-5 space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-bold uppercase tracking-widest text-[#f2c483]">
                  Temperature
                </p>
                <span className="rounded-full bg-[#ff5a36]/20 px-2.5 py-0.5 text-[10px] font-bold text-[#ffb09c]">
                  THERMAL
                </span>
              </div>
              <p className="text-4xl font-bold tracking-tight text-white tabular-nums">
                {weather.temperatureC !== null ? `${weather.temperatureC.toFixed(1)}°C` : "—"}
              </p>
              <p className="capitalize text-sm font-medium text-[#f2d7a8]">
                {weather.weatherDescription || weather.weatherCondition || "—"}
              </p>
              <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#7cb7ff] via-[#f2c483] to-[#ef1200] transition-all"
                  style={{
                    width: `${Math.max(
                      10,
                      Math.min(100, (((weather.temperatureC ?? 20) - 0) / 45) * 100)
                    )}%`,
                  }}
                />
              </div>
            </div>

            {/* Visibility Radial Gauge — Cleared Emerald / Ember / Signal Red */}
            <div
              className={`rounded-xl border ${visTheme.border} bg-gradient-to-br ${visTheme.cardBg} p-5 flex items-center justify-between gap-3`}
            >
              <div className="space-y-1.5 min-w-0">
                <p className={`text-[11px] font-bold uppercase tracking-widest ${visTheme.text}`}>
                  Visibility &amp; Fog
                </p>
                <p className="text-3xl font-bold tracking-tight text-white tabular-nums">
                  {weather.visibilityMeters !== null
                    ? weather.visibilityMeters >= 1000
                      ? `${(weather.visibilityMeters / 1000).toFixed(1)} km`
                      : `${weather.visibilityMeters} m`
                    : "—"}
                </p>
                <p className={`text-xs font-semibold ${visTheme.text}`}>{visTheme.label}</p>
                <p className="text-xs text-[#c8cdd6]">
                  Fog/Mist: {weather.fogMistReported ? "Reported" : "None"}
                </p>
              </div>
              <svg width="68" height="68" viewBox="0 0 68 68" className="shrink-0">
                <circle
                  cx="34"
                  cy="34"
                  r="26"
                  fill="none"
                  stroke="rgba(255,255,255,0.12)"
                  strokeWidth="6.5"
                />
                <circle
                  cx="34"
                  cy="34"
                  r="26"
                  fill="none"
                  stroke={visTheme.stroke}
                  strokeWidth="6.5"
                  strokeLinecap="round"
                  strokeDasharray={ringCirc}
                  strokeDashoffset={ringCirc * (1 - visPct)}
                  transform="rotate(-90 34 34)"
                />
                <text
                  x="34"
                  y="38"
                  textAnchor="middle"
                  fill="#ffffff"
                  fontSize="12"
                  fontWeight="800"
                >
                  {Math.round(visPct * 100)}%
                </text>
              </svg>
            </div>

            {/* Humidity & Rain — Patrol Sky Blue */}
            <div className="rounded-xl border border-[#7cb7ff]/40 bg-gradient-to-br from-[#102238]/75 via-[#0f141b] to-[#0d0f12] p-5 space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-bold uppercase tracking-widest text-[#7cb7ff]">
                  Humidity &amp; Rain
                </p>
                <span className="rounded-full bg-[#7cb7ff]/20 px-2.5 py-0.5 text-[10px] font-bold text-[#c7e0ff] tabular-nums">
                  {weather.rainfallMm1h ?? 0} mm/h
                </span>
              </div>
              <p className="text-4xl font-bold tracking-tight text-white tabular-nums">
                {weather.humidityPct ?? "—"}%
              </p>
              <p className="text-sm font-medium text-[#d4e7ff]">
                {(weather.humidityPct ?? 0) >= 85
                  ? "High moisture — watch fog"
                  : (weather.humidityPct ?? 0) >= 60
                  ? "Moderate air moisture"
                  : "Dry air — low fog risk"}
              </p>
              <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#38bdf8] to-[#7cb7ff] transition-all"
                  style={{ width: `${Math.max(5, Math.min(100, weather.humidityPct ?? 0))}%` }}
                />
              </div>
            </div>

            {/* Wind Compass — Deep Wine / Crimson */}
            <div className="rounded-xl border border-[#dc2626]/45 bg-gradient-to-br from-[#330b14]/75 via-[#150d10] to-[#0d0f12] p-5 flex items-center justify-between gap-3">
              <div className="space-y-1.5">
                <p className="text-[11px] font-bold uppercase tracking-widest text-[#ff7d73]">
                  Wind Telemetry
                </p>
                <p className="text-3xl font-bold tracking-tight text-white tabular-nums">
                  {weather.windSpeedMs !== null ? `${weather.windSpeedMs.toFixed(1)} m/s` : "—"}
                </p>
                <p className="text-xs font-semibold text-[#ffd1cc]">
                  {formatWindDir(weather.windDirectionDeg)}
                </p>
                <p className="text-xs text-[#c8cdd6]">
                  {weather.windSpeedMs !== null
                    ? `${(weather.windSpeedMs * 3.6).toFixed(1)} km/h surface`
                    : "Calm"}
                </p>
              </div>
              <svg width="64" height="64" viewBox="0 0 64 64" className="shrink-0">
                <circle
                  cx="32"
                  cy="32"
                  r="25"
                  fill="rgba(220,38,38,0.12)"
                  stroke="rgba(255,107,97,0.5)"
                  strokeWidth="1.5"
                />
                <text x="32" y="14" textAnchor="middle" fill="#ff7d73" fontSize="9" fontWeight="800">
                  N
                </text>
                <text x="32" y="55" textAnchor="middle" fill="#a1a1aa" fontSize="8">
                  S
                </text>
                <g transform={`rotate(${weather.windDirectionDeg ?? 0} 32 32)`}>
                  <path d="M32 15 L37 34 L32 30 L27 34 Z" fill="#ff4d42" />
                  <circle cx="32" cy="32" r="2.8" fill="#ffffff" />
                </g>
              </svg>
            </div>
          </div>
        )}

        {weather?.forecastSummary && (
          <div className="rounded-xl border border-[#f2c483]/35 bg-[#1b1610] px-4 py-3 text-sm text-[#fae5c4]">
            <span className="mr-2 font-bold uppercase tracking-wider text-[#f2c483]">
              Short-Term Outlook:
            </span>
            {weather.forecastSummary}
          </div>
        )}
      </section>

      {/* Section 2: Interactive 12-Hour Forecast Graphs */}
      <section className="rounded-2xl border border-white/12 bg-[#0b0d10] p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3.5">
          <div className="flex items-center gap-2.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#f2c483]" />
            <h2 className="text-sm font-bold uppercase tracking-wider text-white">
              2. Next 12 Hours — Sightline, Thermal &amp; Wind Trend
            </h2>
          </div>
          <span className="rounded-full border border-[#ff5a36]/40 bg-[#ff5a36]/15 px-3 py-0.5 text-[11px] font-semibold text-[#ffd8cc]">
            Open-Meteo Live · Hover any point
          </span>
        </div>

        {!charts ? (
          <p className="text-sm text-[#c8cdd6] py-6 text-center">
            Loading 12-hour forecast charts...
          </p>
        ) : (
          <div className="space-y-4">
            <div className="grid gap-4 lg:grid-cols-2">
              {/* Visibility & Fog Thresholds */}
              <div className="rounded-xl border border-white/12 bg-[#101318] p-4 sm:p-5 space-y-2.5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#4ade80]">
                      Visibility &amp; Fog Thresholds
                    </h3>
                    <p className="mt-0.5 text-xs text-[#d4d8df]">
                      12h minimum:{" "}
                      <span className="font-bold text-white tabular-nums">
                        {(charts.minVis12 / 1000).toFixed(1)} km
                      </span>
                      {activeVisPt && (
                        <span className="ml-2 text-[#f2c483] font-semibold">
                          · {activeVisPt.p.label}: {(activeVisPt.p.visibilityM / 1000).toFixed(1)} km (
                          {wmoShort(activeVisPt.p.code)})
                        </span>
                      )}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 text-[11px] text-[#c8cdd6]">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-0.5 w-3.5 bg-[#ef1200]" /> 1 km fog
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-0.5 w-3.5 bg-[#f2c483]" /> 2.5 km mist
                    </span>
                  </div>
                </div>

                <svg
                  viewBox={`0 0 ${charts.W} ${charts.H}`}
                  className="w-full h-auto overflow-visible"
                  onMouseLeave={() => setHoverVisIdx(null)}
                >
                  <defs>
                    <linearGradient id="sygnalVisGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#4ade80" stopOpacity="0.38" />
                      <stop offset="60%" stopColor="#f2c483" stopOpacity="0.18" />
                      <stop offset="100%" stopColor="#ef1200" stopOpacity="0.12" />
                    </linearGradient>
                  </defs>

                  {[0, 2500, 5000, 7500, 10000].map((v) => {
                    if (v > charts.maxVis) return null;
                    const y = charts.visY(v);
                    return (
                      <g key={v}>
                        <line
                          x1={charts.padL}
                          x2={charts.W - charts.padR}
                          y1={y}
                          y2={y}
                          stroke={v === 2500 ? "#f2c483" : "rgba(255,255,255,0.1)"}
                          strokeDasharray={v === 2500 ? "4 4" : undefined}
                          strokeWidth={v === 2500 ? 1.3 : 1}
                        />
                        <text
                          x={charts.padL - 7}
                          y={y + 3.5}
                          textAnchor="end"
                          fill="#cbd5e1"
                          fontSize="10"
                          fontWeight="600"
                        >
                          {(v / 1000).toFixed(v === 2500 || v === 7500 ? 1 : 0)}k
                        </text>
                      </g>
                    );
                  })}

                  <line
                    x1={charts.padL}
                    x2={charts.W - charts.padR}
                    y1={charts.visY(1000)}
                    y2={charts.visY(1000)}
                    stroke="#ef1200"
                    strokeDasharray="4 4"
                    strokeWidth="1.5"
                  />

                  <path d={charts.visArea} fill="url(#sygnalVisGrad)" />
                  <path
                    d={charts.visLine}
                    fill="none"
                    stroke="#4ade80"
                    strokeWidth="2.8"
                    strokeLinejoin="round"
                  />

                  {charts.visPts.map((pt, i) => {
                    const isActive = hoverVisIdx === i;
                    const dotColor =
                      pt.p.visibilityM < 1000
                        ? "#ef1200"
                        : pt.p.visibilityM < 2500
                        ? "#f2c483"
                        : "#4ade80";
                    return (
                      <g
                        key={pt.p.time}
                        onMouseEnter={() => setHoverVisIdx(i)}
                        className="cursor-pointer"
                      >
                        <rect
                          x={pt.x - 16}
                          y={charts.padT}
                          width={32}
                          height={charts.plotH + 22}
                          fill="transparent"
                        />
                        <circle
                          cx={pt.x}
                          cy={pt.y}
                          r={isActive ? 6 : 3.6}
                          fill={dotColor}
                          stroke="#0b0d10"
                          strokeWidth="2"
                        />
                        {(i % 2 === 0 || isActive) && (
                          <text
                            x={pt.x}
                            y={charts.H - 8}
                            textAnchor="middle"
                            fill={isActive ? "#ffffff" : "#cbd5e1"}
                            fontSize="10"
                            fontWeight={isActive ? "800" : "500"}
                          >
                            {pt.p.label}
                          </text>
                        )}
                      </g>
                    );
                  })}
                </svg>
              </div>

              {/* Temperature Crimson-Gold Line + Patrol-Blue Humidity Bars */}
              <div className="rounded-xl border border-white/12 bg-[#131012] p-4 sm:p-5 space-y-2.5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#ff7d73]">
                      Temperature &amp; Humidity Profile
                    </h3>
                    <p className="mt-0.5 text-xs text-[#d4d8df]">
                      Range:{" "}
                      <span className="font-bold text-white tabular-nums">
                        {charts.minTemp12.toFixed(0)}° – {charts.maxTemp12.toFixed(0)}°C
                      </span>
                      {activeTempPt && (
                        <span className="ml-2 text-[#7cb7ff] font-semibold">
                          · {activeTempPt.p.label}: {activeTempPt.p.tempC.toFixed(1)}°C /{" "}
                          {activeTempPt.p.humidityPct}%
                        </span>
                      )}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 text-[11px] text-[#c8cdd6]">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-0.5 w-3.5 bg-[#ff4d42]" /> Temp °C
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-sm bg-[#7cb7ff]/60" /> Humidity %
                    </span>
                  </div>
                </div>

                <svg
                  viewBox={`0 0 ${charts.W} ${charts.H}`}
                  className="w-full h-auto overflow-visible"
                  onMouseLeave={() => setHoverTempIdx(null)}
                >
                  <defs>
                    <linearGradient id="sygnalTempLine" x1="0" y1="0" x2="1" y2="0">
                      <stop offset="0%" stopColor="#f2c483" />
                      <stop offset="50%" stopColor="#ff5a36" />
                      <stop offset="100%" stopColor="#ef1200" />
                    </linearGradient>
                  </defs>

                  {[0, 0.33, 0.66, 1].map((frac) => {
                    const y = charts.padT + charts.plotH * (1 - frac);
                    const val = charts.minT + (charts.maxT - charts.minT) * frac;
                    return (
                      <g key={frac}>
                        <line
                          x1={charts.padL}
                          x2={charts.W - charts.padR}
                          y1={y}
                          y2={y}
                          stroke="rgba(255,255,255,0.09)"
                        />
                        <text
                          x={charts.padL - 7}
                          y={y + 3.5}
                          textAnchor="end"
                          fill="#f2c483"
                          fontSize="10"
                          fontWeight="600"
                        >
                          {val.toFixed(0)}°
                        </text>
                      </g>
                    );
                  })}

                  {charts.tempPts.map((pt, i) => {
                    const barTop = charts.humY(pt.p.humidityPct);
                    const barH = charts.padT + charts.plotH - barTop;
                    const isActive = hoverTempIdx === i;
                    return (
                      <rect
                        key={`hum-${pt.p.time}`}
                        x={pt.x - 8}
                        y={barTop}
                        width={16}
                        height={Math.max(2, barH)}
                        rx={3}
                        fill={isActive ? "rgba(124,183,255,0.68)" : "rgba(124,183,255,0.28)"}
                      />
                    );
                  })}

                  <path
                    d={charts.tempLine}
                    fill="none"
                    stroke="url(#sygnalTempLine)"
                    strokeWidth="3"
                    strokeLinejoin="round"
                  />

                  {charts.tempPts.map((pt, i) => {
                    const isActive = hoverTempIdx === i;
                    return (
                      <g
                        key={pt.p.time}
                        onMouseEnter={() => setHoverTempIdx(i)}
                        className="cursor-pointer"
                      >
                        <rect
                          x={pt.x - 16}
                          y={charts.padT}
                          width={32}
                          height={charts.plotH + 22}
                          fill="transparent"
                        />
                        <circle
                          cx={pt.x}
                          cy={pt.y}
                          r={isActive ? 6 : 3.6}
                          fill="#ff5a36"
                          stroke="#0b0d10"
                          strokeWidth="2"
                        />
                        {(i % 2 === 0 || isActive) && (
                          <text
                            x={pt.x}
                            y={charts.H - 8}
                            textAnchor="middle"
                            fill={isActive ? "#ffffff" : "#cbd5e1"}
                            fontSize="10"
                            fontWeight={isActive ? "800" : "500"}
                          >
                            {pt.p.label}
                          </text>
                        )}
                      </g>
                    );
                  })}
                </svg>
              </div>
            </div>

            {/* Layered Crimson Wind Bar Strip */}
            <div className="rounded-xl border border-[#dc2626]/30 bg-gradient-to-r from-[#1d0b0d] via-[#110f12] to-[#111318] p-4 sm:p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#ff7d73]">
                  12-Hour Wind Speed (km/h) &amp; Rain Timeline
                </h3>
                <span className="text-xs text-[#d4d8df]">
                  Peak wind:{" "}
                  <strong className="text-[#f2c483] tabular-nums">
                    {Math.max(...hourly.map((p) => p.windKmh)).toFixed(1)} km/h
                  </strong>
                </span>
              </div>
              <div className="grid grid-cols-12 gap-2 items-end h-20">
                {hourly.map((pt) => {
                  const pct = Math.max(16, Math.round((pt.windKmh / charts.maxWind) * 100));
                  const hasRain = pt.precipMm > 0;
                  return (
                    <div
                      key={`w-${pt.time}`}
                      className="flex flex-col items-center gap-1.5 h-full justify-end"
                      title={`${pt.label}: ${pt.windKmh} km/h wind · ${pt.precipMm} mm rain · ${wmoShort(
                        pt.code
                      )}`}
                    >
                      <span className="text-[11px] font-mono font-bold text-white tabular-nums">
                        {Math.round(pt.windKmh)}
                      </span>
                      <div
                        className={`w-full rounded-t-md transition-all ${
                          hasRain
                            ? "bg-gradient-to-t from-[#1d4ed8] to-[#7cb7ff]"
                            : "bg-gradient-to-t from-[#7f1d1d] via-[#dc2626] to-[#ff6b57]"
                        }`}
                        style={{ height: `${Math.max(18, Math.round(pct * 0.62))}%` }}
                      />
                      <span className="text-[10px] font-medium text-[#c8cdd6]">
                        {pt.label.slice(0, 2)}h
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Section 3: Groq Safety Assessment */}
      <section className="rounded-2xl border border-white/12 bg-[#0b0d10] p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/10 pb-4">
          <div>
            <div className="flex items-center gap-2.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#ef1200]" />
              <h2 className="text-sm font-bold uppercase tracking-wider text-white">
                3. Groq Highway Weather Safety Assessment
              </h2>
            </div>
            <p className="mt-1 text-xs text-[#c8cdd6]">
              AI-generated operational guidance derived strictly from the live OpenWeather observation above.
            </p>
          </div>
          {analysis && (
            <div className="flex items-center gap-2">
              <span
                className={`rounded-full border px-3.5 py-1 text-xs font-bold tracking-wider ${riskBadgeStyle(
                  analysis.riskLevel
                )}`}
              >
                {analysis.riskLevel} RISK
              </span>
              <span className="rounded-full border border-white/20 bg-white/[0.06] px-3 py-1 text-xs font-semibold uppercase text-[#e6e8ee]">
                Confidence: {analysis.confidence}
              </span>
            </div>
          )}
        </div>

        {!analysis ? (
          <div className="rounded-xl border border-dashed border-white/25 bg-[#12141a] p-6 text-center space-y-2">
            <p className="text-sm font-semibold text-white">
              No Groq weather assessment generated for {selectedZone?.name} yet.
            </p>
            <p className="text-xs text-[#c8cdd6]">
              Click <strong>Run Groq Analysis</strong> above to evaluate visibility, rainfall, wind, and braking risks.
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            {/* Risk Spectrum Meter */}
            <div className="grid grid-cols-4 gap-2">
              {["LOW", "MODERATE", "HIGH", "CRITICAL"].map((lbl, idx) => {
                const active = idx === riskMeterIndex(analysis.riskLevel);
                const barColors = [
                  "bg-[#4ade80]",
                  "bg-[#f2c483]",
                  "bg-[#ff5a36]",
                  "bg-[#ef1200]",
                ];
                return (
                  <div key={lbl} className="space-y-1.5">
                    <div
                      className={`h-2.5 rounded-full transition-all ${
                        idx <= riskMeterIndex(analysis.riskLevel)
                          ? barColors[idx]
                          : "bg-white/10"
                      } ${active ? "ring-1 ring-white/40" : "opacity-55"}`}
                    />
                    <p
                      className={`text-center text-[10px] font-bold tracking-widest ${
                        active ? "text-white" : "text-[#9ca3af]"
                      }`}
                    >
                      {lbl}
                    </p>
                  </div>
                );
              })}
            </div>

            <p className="rounded-xl border border-[#ef1200]/30 border-l-4 border-l-[#ef1200] bg-gradient-to-r from-[#280c0d] to-[#111317] p-4 sm:p-5 text-[15px] leading-relaxed text-[#f8f9fb]">
              {analysis.executiveSummary}
            </p>

            {/* Operational Cards — Crimson / Headlight Gold / Cleared Green / Patrol Blue */}
            <div className="grid gap-4 md:grid-cols-2">
              <div className="rounded-xl border border-[#ef1200]/40 bg-gradient-to-br from-[#2f0a0d]/70 to-[#110f12] p-5 space-y-3">
                <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#ff7d73]">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#ef1200]" />
                  Identified Road Hazards
                </h3>
                <ul className="list-disc pl-5 space-y-2 text-[13px] text-[#f1f3f7] leading-relaxed">
                  {analysis.identifiedHazards.map((h, i) => (
                    <li key={i}>{h}</li>
                  ))}
                </ul>
              </div>

              <div className="rounded-xl border border-[#f2c483]/40 bg-gradient-to-br from-[#2b2011]/65 to-[#121214] p-5 space-y-3">
                <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#f2c483]">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#f2c483]" />
                  Driving &amp; Speed Precautions
                </h3>
                <ul className="list-disc pl-5 space-y-2 text-[13px] text-[#f1f3f7] leading-relaxed">
                  {analysis.drivingPrecautions.map((p, i) => (
                    <li key={i}>{p}</li>
                  ))}
                </ul>
              </div>

              <div className="rounded-xl border border-[#4ade80]/35 bg-gradient-to-br from-[#0e2619]/70 to-[#0e1211] p-5 space-y-3">
                <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#4ade80]">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#4ade80]" />
                  Recommended Operator Actions
                </h3>
                <ul className="list-disc pl-5 space-y-2 text-[13px] text-[#f1f3f7] leading-relaxed">
                  {analysis.recommendedOperatorActions.map((a, i) => (
                    <li key={i}>{a}</li>
                  ))}
                </ul>
              </div>

              <div className="rounded-xl border border-[#7cb7ff]/40 bg-gradient-to-br from-[#102238]/75 to-[#0f1217] p-5 space-y-3">
                <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#7cb7ff]">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#7cb7ff]" />
                  Suggested Driver Advisories
                </h3>
                <ul className="list-disc pl-5 space-y-2 text-[13px] text-[#f1f3f7] leading-relaxed">
                  {analysis.driverAdvisoryMessages.map((m, i) => (
                    <li key={i}>{m}</li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3.5 text-xs text-[#c8cdd6]">
              <span>{analysis.measuredVsInferredNote}</span>
              <span className="font-mono">
                Model: {analysis.modelUsed} · Generated:{" "}
                {formatIstTimestamp(analysis.generatedAt)}
              </span>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
