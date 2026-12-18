"use client";

import { useEffect, useState } from "react";
import { formatIstTimestamp } from "@/lib/ahead/format";
import type { GroqWeatherAnalysis } from "@/lib/ahead/groq-weather";
import type { WeatherObservation, Zone } from "@/lib/ahead/types";

interface WeatherIntelligenceClientProps {
  zones: Zone[];
  initialZoneId: string;
}

function formatWindDir(deg: number | null): string {
  if (deg === null) return "—";
  const dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  return `${dirs[Math.round(deg / 45) % 8]} (${deg}°)`;
}

function riskBadgeClass(level: GroqWeatherAnalysis["riskLevel"]): string {
  switch (level) {
    case "CRITICAL":
      return "bg-red-100 text-red-900 border-red-300";
    case "HIGH":
      return "bg-orange-100 text-orange-900 border-orange-300";
    case "MODERATE":
      return "bg-amber-100 text-amber-900 border-amber-300";
    default:
      return "bg-emerald-100 text-emerald-900 border-emerald-300";
  }
}

export default function WeatherIntelligenceClient({
  zones,
  initialZoneId,
}: WeatherIntelligenceClientProps) {
  const [zoneId, setZoneId] = useState(initialZoneId);
  const [weather, setWeather] = useState<WeatherObservation | null>(null);
  const [analysis, setAnalysis] = useState<GroqWeatherAnalysis | null>(null);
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

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight text-[#0b1d33]">
              Weather Intelligence
            </h1>
            <span className="rounded bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
              Actual API Data · OpenWeather + Groq
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-600">
            Given current weather conditions at {selectedZone?.name}, what should highway authorities and motorists do to maintain road safety?
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Select highway zone"
            value={zoneId}
            onChange={(e) => setZoneId(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-[#0b1d33]"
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
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-[#0b1d33] hover:bg-slate-50 disabled:opacity-50"
          >
            {loadingWeather ? "Refreshing..." : "Refresh weather"}
          </button>
          <button
            type="button"
            onClick={() => void handleRunGroqWeatherAnalysis(true)}
            disabled={runningGroq || !weather || weather.status === "unconfigured"}
            className="rounded-md bg-[#2457d6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1b44ab] disabled:opacity-50"
          >
            {runningGroq ? "Analysing weather..." : "Run Groq Weather Analysis"}
          </button>
        </div>
      </header>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800"
        >
          {error}
        </div>
      )}

      {/* Section 1: Measured OpenWeather Conditions */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-[#0b1d33]">
            1. Measured Zone Weather Observations
          </h2>
          {weather?.observedAt && (
            <span className="text-xs text-slate-500">
              Observed: {formatIstTimestamp(weather.observedAt)} · {weather.source}
            </span>
          )}
        </div>

        {!weather ? (
          <p className="text-xs text-slate-500">Loading OpenWeather data...</p>
        ) : weather.status === "unconfigured" || weather.status === "unavailable" ? (
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
            <strong>Weather unavailable:</strong> {weather.error}
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-4 text-xs">
            <div className="rounded-lg bg-slate-50 border border-slate-200 p-3.5">
              <p className="text-slate-500">Temperature &amp; Condition</p>
              <p className="mt-1 text-lg font-semibold text-[#0b1d33]">
                {weather.temperatureC ?? "—"}°C
              </p>
              <p className="capitalize text-slate-600">
                {weather.weatherDescription || weather.weatherCondition || "—"}
              </p>
            </div>
            <div className="rounded-lg bg-slate-50 border border-slate-200 p-3.5">
              <p className="text-slate-500">Visibility &amp; Fog/Mist</p>
              <p className="mt-1 text-lg font-semibold text-[#0b1d33]">
                {weather.visibilityMeters !== null
                  ? `${weather.visibilityMeters} m`
                  : "Not reported"}
              </p>
              <p className="text-slate-600">
                Fog/Mist: {weather.fogMistReported ? "Reported" : "Not reported"}
              </p>
            </div>
            <div className="rounded-lg bg-slate-50 border border-slate-200 p-3.5">
              <p className="text-slate-500">Humidity &amp; Rainfall (1h)</p>
              <p className="mt-1 text-lg font-semibold text-[#0b1d33]">
                {weather.humidityPct ?? "—"}% · {weather.rainfallMm1h ?? 0} mm
              </p>
              <p className="text-slate-600">
                Wind: {weather.windSpeedMs ?? "—"} m/s {formatWindDir(weather.windDirectionDeg)}
              </p>
            </div>
            <div className="rounded-lg bg-slate-50 border border-slate-200 p-3.5">
              <p className="text-slate-500">Short-Term Forecast</p>
              <p className="mt-1 text-xs font-medium text-[#0b1d33] leading-relaxed">
                {weather.forecastSummary || "Forecast unavailable"}
              </p>
            </div>
          </div>
        )}
      </section>

      {/* Section 2: Groq Highway Weather Safety Analysis */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-base font-semibold text-[#0b1d33]">
              2. Groq Highway Weather Safety Assessment
            </h2>
            <p className="text-xs text-slate-500">
              AI-generated operational guidance derived strictly from the OpenWeather observation above.
            </p>
          </div>
          {analysis && (
            <div className="flex items-center gap-2">
              <span
                className={`rounded border px-2.5 py-1 text-xs font-semibold ${riskBadgeClass(
                  analysis.riskLevel
                )}`}
              >
                {analysis.riskLevel} RISK
              </span>
              <span className="rounded border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold uppercase text-slate-700">
                Confidence: {analysis.confidence}
              </span>
            </div>
          )}
        </div>

        {!analysis ? (
          <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-6 text-center space-y-2">
            <p className="text-sm font-medium text-[#0b1d33]">
              No Groq weather assessment generated for {selectedZone?.name} yet.
            </p>
            <p className="text-xs text-slate-500">
              Click <strong>Run Groq Weather Analysis</strong> above to evaluate visibility, rainfall, wind, and braking risks.
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            <p className="text-sm leading-relaxed text-[#0b1d33]">
              {analysis.executiveSummary}
            </p>

            <div className="grid gap-4 md:grid-cols-2 text-xs">
              <div className="rounded-lg border border-slate-200 p-4 space-y-2">
                <h3 className="font-semibold text-[#0b1d33]">Identified Road Hazards</h3>
                <ul className="list-disc pl-4 space-y-1 text-slate-600">
                  {analysis.identifiedHazards.map((h, i) => (
                    <li key={i}>{h}</li>
                  ))}
                </ul>
              </div>
              <div className="rounded-lg border border-slate-200 p-4 space-y-2">
                <h3 className="font-semibold text-[#0b1d33]">Driving &amp; Speed Precautions</h3>
                <ul className="list-disc pl-4 space-y-1 text-slate-600">
                  {analysis.drivingPrecautions.map((p, i) => (
                    <li key={i}>{p}</li>
                  ))}
                </ul>
              </div>
              <div className="rounded-lg border border-slate-200 p-4 space-y-2">
                <h3 className="font-semibold text-[#0b1d33]">Recommended Operator Actions</h3>
                <ul className="list-disc pl-4 space-y-1 text-slate-600">
                  {analysis.recommendedOperatorActions.map((a, i) => (
                    <li key={i}>{a}</li>
                  ))}
                </ul>
              </div>
              <div className="rounded-lg border border-blue-200 bg-blue-50/50 p-4 space-y-2">
                <h3 className="font-semibold text-[#0b1d33]">Suggested Driver Advisories</h3>
                <ul className="list-disc pl-4 space-y-1 text-slate-700">
                  {analysis.driverAdvisoryMessages.map((m, i) => (
                    <li key={i}>{m}</li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500">
              <span>{analysis.measuredVsInferredNote}</span>
              <span>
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
