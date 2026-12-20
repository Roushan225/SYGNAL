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
      return "border-red-500/50 bg-red-500/20 text-red-200";
    case "HIGH":
      return "border-orange-500/50 bg-orange-500/20 text-orange-200";
    case "MODERATE":
      return "border-amber-400/50 bg-amber-400/20 text-amber-200";
    default:
      return "border-emerald-400/50 bg-emerald-500/20 text-emerald-200";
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

function visibilityColor(visM: number | null): {
  stroke: string;
  text: string;
  glow: string;
  label: string;
  cardGrad: string;
  border: string;
} {
  if (visM !== null && visM < 1000) {
    return {
      stroke: "#ef4444",
      text: "text-red-300",
      glow: "bg-red-500/20",
      label: "Dense Fog Risk",
      cardGrad: "from-red-500/20 via-[#151114] to-[#0f1014]",
      border: "border-red-500/40",
    };
  }
  if (visM !== null && visM < 3000) {
    return {
      stroke: "#f59e0b",
      text: "text-amber-300",
      glow: "bg-amber-500/20",
      label: "Reduced Visibility",
      cardGrad: "from-amber-500/20 via-[#151310] to-[#0f1014]",
      border: "border-amber-500/40",
    };
  }
  return {
    stroke: "#10b981",
    text: "text-emerald-300",
    glow: "bg-emerald-500/20",
    label: "Clear Sightline",
    cardGrad: "from-emerald-500/18 via-[#101614] to-[#0f1014]",
    border: "border-emerald-500/35",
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

  // Fetch real 12-hour forecast from free Open-Meteo API for the zone centroid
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

  const visStyle = visibilityColor(weather?.visibilityMeters ?? null);
  const visPct =
    weather?.visibilityMeters !== null && weather?.visibilityMeters !== undefined
      ? Math.max(0, Math.min(1, weather.visibilityMeters / 10000))
      : 0;
  const ringCirc = 2 * Math.PI * 24;

  // Compute SVG chart geometry for 12h Visibility & Temperature/Humidity graphs
  const charts = useMemo(() => {
    if (hourly.length < 2) return null;
    const W = 520;
    const H = 190;
    const padL = 42;
    const padR = 16;
    const padT = 18;
    const padB = 28;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const stepX = plotW / (hourly.length - 1);

    // Visibility chart (0 .. max(10000, maxVis))
    const maxVis = Math.max(10000, ...hourly.map((p) => p.visibilityM));
    const visY = (v: number) => padT + plotH - (Math.max(0, v) / maxVis) * plotH;
    const visPts = hourly.map((p, i) => ({ x: padL + i * stepX, y: visY(p.visibilityM), p }));
    const visLine = visPts.map((pt, i) => `${i === 0 ? "M" : "L"}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(" ");
    const visArea = `${visLine} L${visPts[visPts.length - 1].x.toFixed(1)},${(padT + plotH).toFixed(1)} L${visPts[0].x.toFixed(1)},${(padT + plotH).toFixed(1)} Z`;

    // Temperature + Humidity chart
    const temps = hourly.map((p) => p.tempC);
    const minT = Math.floor(Math.min(...temps) - 2);
    const maxT = Math.ceil(Math.max(...temps) + 2);
    const spanT = Math.max(4, maxT - minT);
    const tempY = (t: number) => padT + plotH - ((t - minT) / spanT) * plotH;
    const humY = (h: number) => padT + plotH - (Math.max(0, Math.min(100, h)) / 100) * plotH;
    const tempPts = hourly.map((p, i) => ({ x: padL + i * stepX, y: tempY(p.tempC), p }));
    const tempLine = tempPts.map((pt, i) => `${i === 0 ? "M" : "L"}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(" ");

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
    <div className="space-y-6">
      {/* Header */}
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-white/10 pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-white">
              Weather Intelligence
            </h1>
            <span className="rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
              Live · OpenWeather + Open-Meteo + Groq
            </span>
          </div>
          <p className="mt-1 text-xs text-zinc-400">
            Live atmospheric telemetry, 12-hour fog/visibility trends, and AI safety guidance for{" "}
            <span className="font-semibold text-zinc-200">{selectedZone?.name}</span>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Select highway zone"
            value={zoneId}
            onChange={(e) => setZoneId(e.target.value)}
            className="rounded-lg border border-white/15 bg-[#14161c] px-3 py-2 text-xs font-medium text-zinc-100 focus:border-cyan-400 focus:outline-none"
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
            className="rounded-lg border border-white/15 bg-[#14161c] px-3.5 py-2 text-xs font-semibold text-zinc-100 transition hover:border-cyan-400/60 hover:text-cyan-200 disabled:opacity-50"
          >
            {loadingWeather ? "Refreshing..." : "Refresh weather"}
          </button>
          <button
            type="button"
            onClick={() => void handleRunGroqWeatherAnalysis(true)}
            disabled={runningGroq || !weather || weather.status === "unconfigured"}
            className="rounded-lg bg-gradient-to-r from-[#e10600] to-[#ff4d2e] px-4 py-2 text-xs font-bold text-white shadow-[0_6px_20px_rgba(225,6,0,0.35)] transition hover:brightness-110 disabled:opacity-50"
          >
            {runningGroq ? "Analysing weather..." : "Run Groq Weather Analysis"}
          </button>
        </div>
      </header>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-500/45 bg-red-500/15 px-4 py-3 text-xs font-medium text-red-200"
        >
          {error}
        </div>
      )}

      {/* Section 1: Color-coded Live Weather Gauges */}
      <section className="rounded-2xl border border-white/10 bg-[#0d0f14] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-cyan-400 shadow-[0_0_10px_#22d3ee]" />
            <h2 className="text-sm font-bold uppercase tracking-wider text-zinc-100">
              1. Measured Zone Weather Observations
            </h2>
          </div>
          {weather?.observedAt && (
            <span className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-[11px] font-mono text-zinc-300">
              Observed {formatIstTimestamp(weather.observedAt)} · {weather.source}
            </span>
          )}
        </div>

        {!weather ? (
          <p className="text-xs text-zinc-400">Loading OpenWeather data...</p>
        ) : weather.status === "unconfigured" || weather.status === "unavailable" ? (
          <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs text-amber-200">
            <strong>Weather unavailable:</strong> {weather.error}
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4 text-xs">
            {/* Temperature Card — Amber/Orange */}
            <div className="relative overflow-hidden rounded-xl border border-amber-500/35 bg-gradient-to-br from-amber-500/20 via-[#16130f] to-[#0f1014] p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <p className="text-[10px] font-bold uppercase tracking-widest text-amber-300">
                  Temperature
                </p>
                <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
                  Thermal
                </span>
              </div>
              <p className="text-3xl font-black tracking-tight text-white tabular-nums">
                {weather.temperatureC !== null ? `${weather.temperatureC.toFixed(1)}°C` : "—"}
              </p>
              <p className="capitalize text-xs font-medium text-amber-100/90">
                {weather.weatherDescription || weather.weatherCondition || "—"}
              </p>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-sky-400 via-amber-400 to-orange-500 transition-all"
                  style={{
                    width: `${Math.max(
                      8,
                      Math.min(100, (((weather.temperatureC ?? 20) - 0) / 45) * 100)
                    )}%`,
                  }}
                />
              </div>
            </div>

            {/* Visibility Radial Gauge — Emerald / Amber / Red */}
            <div
              className={`relative overflow-hidden rounded-xl border ${visStyle.border} bg-gradient-to-br ${visStyle.cardGrad} p-4 flex items-center justify-between gap-3`}
            >
              <div className="space-y-1.5 min-w-0">
                <p className={`text-[10px] font-bold uppercase tracking-widest ${visStyle.text}`}>
                  Visibility &amp; Fog
                </p>
                <p className="text-2xl font-black tracking-tight text-white tabular-nums">
                  {weather.visibilityMeters !== null
                    ? weather.visibilityMeters >= 1000
                      ? `${(weather.visibilityMeters / 1000).toFixed(1)} km`
                      : `${weather.visibilityMeters} m`
                    : "—"}
                </p>
                <p className={`text-[11px] font-semibold ${visStyle.text}`}>{visStyle.label}</p>
                <p className="text-[10px] text-zinc-400">
                  Fog/Mist: {weather.fogMistReported ? "Reported" : "Not reported"}
                </p>
              </div>
              <svg width="64" height="64" viewBox="0 0 64 64" className="shrink-0">
                <circle
                  cx="32"
                  cy="32"
                  r="24"
                  fill="none"
                  stroke="rgba(255,255,255,0.1)"
                  strokeWidth="6"
                />
                <circle
                  cx="32"
                  cy="32"
                  r="24"
                  fill="none"
                  stroke={visStyle.stroke}
                  strokeWidth="6"
                  strokeLinecap="round"
                  strokeDasharray={ringCirc}
                  strokeDashoffset={ringCirc * (1 - visPct)}
                  transform="rotate(-90 32 32)"
                />
                <text
                  x="32"
                  y="36"
                  textAnchor="middle"
                  fill="#ffffff"
                  fontSize="11"
                  fontWeight="800"
                >
                  {Math.round(visPct * 100)}%
                </text>
              </svg>
            </div>

            {/* Humidity & Rain — Cyan/Sky */}
            <div className="relative overflow-hidden rounded-xl border border-sky-500/35 bg-gradient-to-br from-sky-500/20 via-[#0f151b] to-[#0f1014] p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <p className="text-[10px] font-bold uppercase tracking-widest text-sky-300">
                  Humidity &amp; Rain
                </p>
                <span className="rounded-full bg-sky-500/20 px-2 py-0.5 text-[10px] font-semibold text-sky-200 tabular-nums">
                  {weather.rainfallMm1h ?? 0} mm/h
                </span>
              </div>
              <p className="text-3xl font-black tracking-tight text-white tabular-nums">
                {weather.humidityPct ?? "—"}%
              </p>
              <p className="text-[11px] text-sky-100/80">
                {(weather.humidityPct ?? 0) >= 85
                  ? "High moisture — watch for fog"
                  : (weather.humidityPct ?? 0) >= 60
                  ? "Moderate air moisture"
                  : "Dry air — low fog risk"}
              </p>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-blue-500 transition-all"
                  style={{ width: `${Math.max(4, Math.min(100, weather.humidityPct ?? 0))}%` }}
                />
              </div>
            </div>

            {/* Wind Compass — Indigo/Violet */}
            <div className="relative overflow-hidden rounded-xl border border-indigo-500/35 bg-gradient-to-br from-indigo-500/20 via-[#12111a] to-[#0f1014] p-4 flex items-center justify-between gap-3">
              <div className="space-y-1.5">
                <p className="text-[10px] font-bold uppercase tracking-widest text-indigo-300">
                  Wind Telemetry
                </p>
                <p className="text-2xl font-black tracking-tight text-white tabular-nums">
                  {weather.windSpeedMs !== null ? `${weather.windSpeedMs.toFixed(1)} m/s` : "—"}
                </p>
                <p className="text-[11px] font-semibold text-indigo-200">
                  {formatWindDir(weather.windDirectionDeg)}
                </p>
                <p className="text-[10px] text-zinc-400">
                  {weather.windSpeedMs !== null
                    ? `${(weather.windSpeedMs * 3.6).toFixed(1)} km/h surface`
                    : "Calm"}
                </p>
              </div>
              <svg width="60" height="60" viewBox="0 0 60 60" className="shrink-0">
                <circle
                  cx="30"
                  cy="30"
                  r="24"
                  fill="rgba(99,102,241,0.1)"
                  stroke="rgba(129,140,248,0.4)"
                  strokeWidth="1.5"
                />
                <text x="30" y="13" textAnchor="middle" fill="#a5b4fc" fontSize="8" fontWeight="700">
                  N
                </text>
                <text x="30" y="52" textAnchor="middle" fill="#71717a" fontSize="7">
                  S
                </text>
                <g transform={`rotate(${weather.windDirectionDeg ?? 0} 30 30)`}>
                  <path d="M30 14 L35 32 L30 28 L25 32 Z" fill="#818cf8" />
                  <circle cx="30" cy="30" r="2.5" fill="#ffffff" />
                </g>
              </svg>
            </div>
          </div>
        )}

        {weather?.forecastSummary && (
          <div className="rounded-lg border border-cyan-500/25 bg-cyan-500/10 px-4 py-2.5 text-xs text-cyan-100">
            <span className="mr-2 font-bold uppercase tracking-wider text-cyan-300">
              Short-Term Forecast:
            </span>
            {weather.forecastSummary}
          </div>
        )}
      </section>

      {/* Section 2: Interactive 12-Hour Live Forecast Graphs (Open-Meteo) */}
      <section className="rounded-2xl border border-white/10 bg-[#0d0f14] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-400 shadow-[0_0_10px_#fbbf24]" />
            <h2 className="text-sm font-bold uppercase tracking-wider text-zinc-100">
              2. Next 12 Hours — Visibility, Thermal &amp; Wind Forecast
            </h2>
          </div>
          <span className="rounded-full border border-indigo-400/35 bg-indigo-500/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-indigo-200">
            Open-Meteo Hourly · Hover points
          </span>
        </div>

        {!charts ? (
          <p className="text-xs text-zinc-400 py-6 text-center">
            Loading 12-hour forecast charts...
          </p>
        ) : (
          <div className="space-y-4">
            <div className="grid gap-4 lg:grid-cols-2">
              {/* Visibility & Fog Risk Area Chart */}
              <div className="rounded-xl border border-emerald-500/25 bg-[#10141a] p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-300">
                      Visibility &amp; Fog Thresholds
                    </h3>
                    <p className="text-[11px] text-zinc-400">
                      12h minimum:{" "}
                      <span className="font-bold text-white tabular-nums">
                        {(charts.minVis12 / 1000).toFixed(1)} km
                      </span>
                      {activeVisPt && (
                        <span className="ml-2 text-emerald-200 font-semibold">
                          · {activeVisPt.p.label}: {(activeVisPt.p.visibilityM / 1000).toFixed(1)} km (
                          {wmoShort(activeVisPt.p.code)})
                        </span>
                      )}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 text-[10px] text-zinc-400">
                    <span className="inline-flex items-center gap-1">
                      <span className="h-0.5 w-3 bg-red-400" /> 1 km fog
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="h-0.5 w-3 bg-amber-400" /> 2.5 km mist
                    </span>
                  </div>
                </div>

                <svg
                  viewBox={`0 0 ${charts.W} ${charts.H}`}
                  className="w-full h-auto overflow-visible"
                  onMouseLeave={() => setHoverVisIdx(null)}
                >
                  <defs>
                    <linearGradient id="visGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#10b981" stopOpacity="0.45" />
                      <stop offset="65%" stopColor="#f59e0b" stopOpacity="0.18" />
                      <stop offset="100%" stopColor="#ef4444" stopOpacity="0.06" />
                    </linearGradient>
                  </defs>

                  {/* Gridlines */}
                  {[0, 2500, 5000, 7500, 10000].map((v) => {
                    if (v > charts.maxVis) return null;
                    const y = charts.visY(v);
                    const isFogLine = v === 1000;
                    return (
                      <g key={v}>
                        <line
                          x1={charts.padL}
                          x2={charts.W - charts.padR}
                          y1={y}
                          y2={y}
                          stroke={v === 2500 ? "#f59e0b" : isFogLine ? "#ef4444" : "rgba(255,255,255,0.08)"}
                          strokeDasharray={v === 2500 || isFogLine ? "4 4" : undefined}
                          strokeWidth={v === 2500 ? 1.2 : 1}
                        />
                        <text
                          x={charts.padL - 6}
                          y={y + 3}
                          textAnchor="end"
                          fill="#94a3b8"
                          fontSize="9"
                        >
                          {(v / 1000).toFixed(v === 2500 || v === 7500 ? 1 : 0)}k
                        </text>
                      </g>
                    );
                  })}

                  {/* 1 km Fog Line */}
                  <line
                    x1={charts.padL}
                    x2={charts.W - charts.padR}
                    y1={charts.visY(1000)}
                    y2={charts.visY(1000)}
                    stroke="#ef4444"
                    strokeDasharray="4 4"
                    strokeWidth="1.2"
                  />

                  <path d={charts.visArea} fill="url(#visGrad)" />
                  <path
                    d={charts.visLine}
                    fill="none"
                    stroke="#34d399"
                    strokeWidth="2.5"
                    strokeLinejoin="round"
                  />

                  {charts.visPts.map((pt, i) => {
                    const isActive = hoverVisIdx === i;
                    const dotColor =
                      pt.p.visibilityM < 1000
                        ? "#ef4444"
                        : pt.p.visibilityM < 2500
                        ? "#f59e0b"
                        : "#34d399";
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
                          height={charts.plotH + 20}
                          fill="transparent"
                        />
                        <circle
                          cx={pt.x}
                          cy={pt.y}
                          r={isActive ? 5.5 : 3.2}
                          fill={dotColor}
                          stroke="#0d0f14"
                          strokeWidth="2"
                        />
                        {(i % 2 === 0 || isActive) && (
                          <text
                            x={pt.x}
                            y={charts.H - 8}
                            textAnchor="middle"
                            fill={isActive ? "#ffffff" : "#94a3b8"}
                            fontSize="9"
                            fontWeight={isActive ? "700" : "500"}
                          >
                            {pt.p.label}
                          </text>
                        )}
                      </g>
                    );
                  })}
                </svg>
              </div>

              {/* Temperature Line + Humidity Bars Chart */}
              <div className="rounded-xl border border-amber-500/25 bg-[#121116] p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-amber-300">
                      Temperature &amp; Humidity Profile
                    </h3>
                    <p className="text-[11px] text-zinc-400">
                      Range:{" "}
                      <span className="font-bold text-white tabular-nums">
                        {charts.minTemp12.toFixed(0)}° – {charts.maxTemp12.toFixed(0)}°C
                      </span>
                      {activeTempPt && (
                        <span className="ml-2 text-amber-200 font-semibold">
                          · {activeTempPt.p.label}: {activeTempPt.p.tempC.toFixed(1)}°C /{" "}
                          {activeTempPt.p.humidityPct}%
                        </span>
                      )}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 text-[10px] text-zinc-400">
                    <span className="inline-flex items-center gap-1">
                      <span className="h-0.5 w-3 bg-amber-400" /> Temp °C
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="h-2.5 w-2.5 rounded-sm bg-sky-500/50" /> Humidity %
                    </span>
                  </div>
                </div>

                <svg
                  viewBox={`0 0 ${charts.W} ${charts.H}`}
                  className="w-full h-auto overflow-visible"
                  onMouseLeave={() => setHoverTempIdx(null)}
                >
                  {/* Temp grid */}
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
                          stroke="rgba(255,255,255,0.08)"
                        />
                        <text
                          x={charts.padL - 6}
                          y={y + 3}
                          textAnchor="end"
                          fill="#fbbf24"
                          fontSize="9"
                        >
                          {val.toFixed(0)}°
                        </text>
                      </g>
                    );
                  })}

                  {/* Humidity bars */}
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
                        fill={isActive ? "rgba(56,189,248,0.55)" : "rgba(56,189,248,0.22)"}
                      />
                    );
                  })}

                  {/* Temperature line */}
                  <path
                    d={charts.tempLine}
                    fill="none"
                    stroke="#fbbf24"
                    strokeWidth="2.6"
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
                          height={charts.plotH + 20}
                          fill="transparent"
                        />
                        <circle
                          cx={pt.x}
                          cy={pt.y}
                          r={isActive ? 5.5 : 3.2}
                          fill="#fbbf24"
                          stroke="#0d0f14"
                          strokeWidth="2"
                        />
                        {(i % 2 === 0 || isActive) && (
                          <text
                            x={pt.x}
                            y={charts.H - 8}
                            textAnchor="middle"
                            fill={isActive ? "#ffffff" : "#94a3b8"}
                            fontSize="9"
                            fontWeight={isActive ? "700" : "500"}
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

            {/* Compact 12-Hour Wind Speed Bar Strip */}
            <div className="rounded-xl border border-indigo-500/25 bg-[#11121a] p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-indigo-300">
                  12-Hour Wind Speed (km/h) &amp; Rain Timeline
                </h3>
                <span className="text-[10px] text-zinc-400">
                  Peak wind:{" "}
                  <strong className="text-indigo-200 tabular-nums">
                    {Math.max(...hourly.map((p) => p.windKmh)).toFixed(1)} km/h
                  </strong>
                </span>
              </div>
              <div className="grid grid-cols-12 gap-1.5 items-end h-16">
                {hourly.map((pt) => {
                  const pct = Math.max(12, Math.round((pt.windKmh / charts.maxWind) * 100));
                  const hasRain = pt.precipMm > 0;
                  return (
                    <div
                      key={`w-${pt.time}`}
                      className="flex flex-col items-center gap-1 h-full justify-end"
                      title={`${pt.label}: ${pt.windKmh} km/h wind · ${pt.precipMm} mm rain · ${wmoShort(pt.code)}`}
                    >
                      <span className="text-[9px] font-mono text-zinc-300 tabular-nums">
                        {Math.round(pt.windKmh)}
                      </span>
                      <div
                        className={`w-full rounded-t-md transition-all ${
                          hasRain
                            ? "bg-gradient-to-t from-sky-600 to-cyan-300"
                            : "bg-gradient-to-t from-indigo-600/80 to-violet-400"
                        }`}
                        style={{ height: `${Math.max(14, Math.round(pct * 0.65))}%` }}
                      />
                      <span className="text-[9px] text-zinc-500">{pt.label.slice(0, 2)}h</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Section 3: Groq Highway Weather Safety Assessment */}
      <section className="rounded-2xl border border-white/10 bg-[#0d0f14] p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/10 pb-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full bg-[#e10600] shadow-[0_0_10px_#e10600]" />
              <h2 className="text-sm font-bold uppercase tracking-wider text-zinc-100">
                3. Groq Highway Weather Safety Assessment
              </h2>
            </div>
            <p className="mt-1 text-xs text-zinc-400">
              AI-generated operational guidance derived strictly from the live OpenWeather observation above.
            </p>
          </div>
          {analysis && (
            <div className="flex items-center gap-2">
              <span
                className={`rounded-full border px-3 py-1 text-[11px] font-bold tracking-wider ${riskBadgeStyle(
                  analysis.riskLevel
                )}`}
              >
                {analysis.riskLevel} RISK
              </span>
              <span className="rounded-full border border-white/15 bg-white/[0.06] px-3 py-1 text-[11px] font-semibold uppercase text-zinc-200">
                Confidence: {analysis.confidence}
              </span>
            </div>
          )}
        </div>

        {!analysis ? (
          <div className="rounded-xl border border-dashed border-white/20 bg-[#12141b] p-6 text-center space-y-2">
            <p className="text-sm font-semibold text-white">
              No Groq weather assessment generated for {selectedZone?.name} yet.
            </p>
            <p className="text-xs text-zinc-400">
              Click <strong>Run Groq Weather Analysis</strong> above to evaluate visibility, rainfall, wind, and braking risks.
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            {/* Risk Spectrum Meter */}
            <div className="space-y-1.5">
              <div className="grid grid-cols-4 gap-1.5">
                {["LOW", "MODERATE", "HIGH", "CRITICAL"].map((lbl, idx) => {
                  const active = idx === riskMeterIndex(analysis.riskLevel);
                  const barColors = [
                    "bg-emerald-500",
                    "bg-amber-400",
                    "bg-orange-500",
                    "bg-red-500",
                  ];
                  return (
                    <div key={lbl} className="space-y-1">
                      <div
                        className={`h-2 rounded-full transition-all ${
                          idx <= riskMeterIndex(analysis.riskLevel)
                            ? barColors[idx]
                            : "bg-white/10"
                        } ${active ? "shadow-[0_0_12px_rgba(255,255,255,0.28)]" : "opacity-60"}`}
                      />
                      <p
                        className={`text-center text-[9px] font-bold tracking-widest ${
                          active ? "text-white" : "text-zinc-500"
                        }`}
                      >
                        {lbl}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>

            <p className="rounded-xl border border-white/10 bg-[#13151d] p-4 text-sm leading-relaxed text-zinc-100">
              {analysis.executiveSummary}
            </p>

            {/* Color-coded Operational Guidance Grid */}
            <div className="grid gap-4 md:grid-cols-2 text-xs">
              <div className="rounded-xl border border-amber-500/35 bg-gradient-to-br from-amber-500/12 to-[#101116] p-4 space-y-2.5">
                <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-300">
                  <span className="h-2 w-2 rounded-full bg-amber-400" />
                  Identified Road Hazards
                </h3>
                <ul className="list-disc pl-4 space-y-1.5 text-zinc-200 leading-relaxed">
                  {analysis.identifiedHazards.map((h, i) => (
                    <li key={i}>{h}</li>
                  ))}
                </ul>
              </div>

              <div className="rounded-xl border border-sky-500/35 bg-gradient-to-br from-sky-500/12 to-[#101116] p-4 space-y-2.5">
                <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-sky-300">
                  <span className="h-2 w-2 rounded-full bg-sky-400" />
                  Driving &amp; Speed Precautions
                </h3>
                <ul className="list-disc pl-4 space-y-1.5 text-zinc-200 leading-relaxed">
                  {analysis.drivingPrecautions.map((p, i) => (
                    <li key={i}>{p}</li>
                  ))}
                </ul>
              </div>

              <div className="rounded-xl border border-emerald-500/35 bg-gradient-to-br from-emerald-500/12 to-[#101116] p-4 space-y-2.5">
                <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-300">
                  <span className="h-2 w-2 rounded-full bg-emerald-400" />
                  Recommended Operator Actions
                </h3>
                <ul className="list-disc pl-4 space-y-1.5 text-zinc-200 leading-relaxed">
                  {analysis.recommendedOperatorActions.map((a, i) => (
                    <li key={i}>{a}</li>
                  ))}
                </ul>
              </div>

              <div className="rounded-xl border border-cyan-500/35 bg-gradient-to-br from-cyan-500/14 to-[#101116] p-4 space-y-2.5">
                <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-cyan-300">
                  <span className="h-2 w-2 rounded-full bg-cyan-400" />
                  Suggested Driver Advisories
                </h3>
                <ul className="list-disc pl-4 space-y-1.5 text-zinc-200 leading-relaxed">
                  {analysis.driverAdvisoryMessages.map((m, i) => (
                    <li key={i}>{m}</li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3 text-[11px] text-zinc-400">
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
