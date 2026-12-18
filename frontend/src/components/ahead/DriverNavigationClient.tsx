"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import CorridorVectorMap from "@/components/ahead/CorridorVectorMap";
import SystemTracePanel from "@/components/ahead/SystemTracePanel";
import type { MapRouteResult, MapSearchResult } from "@/lib/ahead/map-provider";
import type {
  Camera,
  DriverRouteSession,
  DriverRouteWarning,
  DriverWarningSummary,
  GeoCoord,
  HazardCandidateRecord,
  RoadSegment,
  SimulationRun,
  SystemTraceEvent,
  Zone,
} from "@/lib/ahead/types";

interface DriverNavigationClientProps {
  publishedWarnings: DriverWarningSummary[];
  initialZones: Zone[];
  initialSegments: RoadSegment[];
  initialCameras: Camera[];
}

export default function DriverNavigationClient({
  publishedWarnings,
  initialZones,
  initialSegments,
  initialCameras,
}: DriverNavigationClientProps) {
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<MapSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [selectedDest, setSelectedDest] = useState<MapSearchResult | null>(null);
  const [routeResult, setRouteResult] = useState<MapRouteResult | null>(null);
  const [routeWarningMsg, setRouteWarningMsg] = useState<string | null>(null);
  const [routeProviderUsed, setRouteProviderUsed] = useState<string | null>(null);

  const [locationMode, setLocationMode] = useState<"simulation" | "live">("simulation");
  const [gpsStatus, setGpsStatus] = useState<string | null>(null);
  const gpsWatchRef = useRef<number | null>(null);

  const [activeSession, setActiveSession] = useState<DriverRouteSession | null>(null);
  const [activeRun, setActiveRun] = useState<SimulationRun | null>(null);
  const [hazards, setHazards] = useState<HazardCandidateRecord[]>([]);
  const [warnings, setWarnings] = useState<DriverRouteWarning[]>([]);
  const [trace, setTrace] = useState<SystemTraceEvent[]>([]);
  const [connMode, setConnMode] = useState<"connecting" | "sse" | "polling">("connecting");

  const [voiceEnabled, setVoiceEnabled] = useState(false);
  const [showTrace, setShowTrace] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const announcedIdsRef = useRef<Set<string>>(new Set());

  const syncFromServer = useCallback(async () => {
    try {
      const res = await fetch("/api/ahead/demo/runs", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as {
        activeRun: SimulationRun | null;
        session: DriverRouteSession | null;
        hazards: HazardCandidateRecord[];
        warnings: DriverRouteWarning[];
        trace: SystemTraceEvent[];
      };
      if (data.activeRun) {
        setActiveRun(data.activeRun);
        setHazards(data.hazards ?? []);
        setTrace(data.trace ?? []);
        if (locationMode === "simulation") {
          setActiveSession(data.session ?? null);
          setWarnings(data.warnings ?? []);
        }
      }
    } catch {
      // keep existing UI state on transient hiccup
    }
  }, [locationMode]);

  useEffect(() => {
    let closed = false;
    let poll: ReturnType<typeof setInterval> | null = null;
    let refreshTimer: ReturnType<typeof setTimeout> | null = null;
    let es: EventSource | null = null;

    const scheduleSync = () => {
      if (closed || refreshTimer) return;
      refreshTimer = setTimeout(() => {
        refreshTimer = null;
        if (!closed) void syncFromServer();
      }, 400);
    };

    fetch("/api/ahead/demo/runs", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (
          data: {
            activeRun: SimulationRun | null;
            session: DriverRouteSession | null;
            hazards: HazardCandidateRecord[];
            warnings: DriverRouteWarning[];
            trace: SystemTraceEvent[];
          } | null
        ) => {
          if (closed || !data?.activeRun) return;
          setActiveRun(data.activeRun);
          setHazards(data.hazards ?? []);
          setTrace(data.trace ?? []);
          if (locationMode === "simulation") {
            setActiveSession(data.session ?? null);
            setWarnings(data.warnings ?? []);
          }
        }
      )
      .catch(() => {});

    const startPoll = () => {
      setConnMode("polling");
      if (poll) return;
      poll = setInterval(() => {
        if (!closed) void syncFromServer();
      }, 2000);
    };

    try {
      es = new EventSource("/api/ahead/delivery/stream?channels=admin:global");
      es.onopen = () => {
        if (!closed) {
          setConnMode("sse");
          if (poll) {
            clearInterval(poll);
            poll = null;
          }
        }
      };
      es.onmessage = () => {
        scheduleSync();
      };
      es.onerror = () => {
        if (!closed) startPoll();
      };
    } catch {
      startPoll();
    }

    return () => {
      closed = true;
      es?.close();
      if (poll) clearInterval(poll);
      if (refreshTimer) clearTimeout(refreshTimer);
    };
  }, [syncFromServer, locationMode]);

  // Deduplicated optional browser SpeechSynthesis alert
  useEffect(() => {
    if (!voiceEnabled || typeof window === "undefined" || !("speechSynthesis" in window)) {
      return;
    }
    for (const w of warnings) {
      if (w.status !== "published" || announcedIdsRef.current.has(w.warningId)) continue;
      announcedIdsRef.current.add(w.warningId);
      const utter = new SpeechSynthesisUtterance(
        `Caution. ${w.message}`
      );
      utter.rate = 0.95;
      utter.lang = "en-IN";
      window.speechSynthesis.speak(utter);
    }
  }, [warnings, voiceEnabled]);

  useEffect(() => {
    return () => {
      if (gpsWatchRef.current !== null && typeof navigator !== "undefined" && navigator.geolocation) {
        navigator.geolocation.clearWatch(gpsWatchRef.current);
      }
    };
  }, []);

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    setSearching(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/ahead/map/search?q=${encodeURIComponent(query.trim())}`
      );
      const data = (await res.json()) as {
        results?: MapSearchResult[];
        warning?: string;
      };
      setSuggestions(data.results ?? []);
      if (data.warning) setRouteWarningMsg(data.warning);
    } catch {
      setError("Destination search failed. Please retry.");
    } finally {
      setSearching(false);
    }
  }

  async function handleSelectDestination(dest: MapSearchResult) {
    setSelectedDest(dest);
    setSuggestions([]);
    setQuery(dest.label);
    setError(null);
    setBusy(true);

    // Use NH-XX North Approach entry as default origin in simulation mode
    const origin: GeoCoord =
      locationMode === "live" && activeSession?.currentPosition
        ? activeSession.currentPosition
        : { lat: 27.99, lng: 77.55 };

    try {
      const res = await fetch(
        `/api/ahead/map/route?fromLat=${origin.lat}&fromLng=${origin.lng}&toLat=${dest.lat}&toLng=${dest.lng}&preferCorridor=${
          locationMode === "simulation" ? "true" : "false"
        }`
      );
      const data = (await res.json()) as {
        route?: MapRouteResult;
        routeProviderUsed?: string;
        error?: string;
      };
      if (!res.ok || !data.route) {
        setError(data.error ?? "Route calculation failed.");
        return;
      }
      setRouteResult(data.route);
      setRouteWarningMsg(data.route.warning ?? null);
      setRouteProviderUsed(data.routeProviderUsed ?? data.route.provider);

      const sessRes = await fetch("/api/ahead/navigation/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          label: locationMode === "live" ? "Live driver" : "Demo driver",
          mode: locationMode,
          originLabel: locationMode === "live" ? "Current location" : "NH-XX North Approach (KM 10)",
          origin,
          destinationLabel: dest.label,
          destination: { lat: dest.lat, lng: dest.lng },
          routeProvider: data.routeProviderUsed ?? data.route.provider,
          routePath: data.route.coordinates.map(([lat, lng]) => ({ lat, lng })),
          distanceMeters: data.route.distanceMeters,
          durationSeconds: data.route.durationSeconds,
        }),
      });
      if (sessRes.ok) {
        const sData = (await sessRes.json()) as { session: DriverRouteSession };
        setActiveSession(sData.session);
        const wRes = await fetch(
          `/api/ahead/navigation/warnings?sessionId=${encodeURIComponent(
            sData.session.sessionId
          )}`
        );
        if (wRes.ok) {
          const wData = (await wRes.json()) as { warnings: DriverRouteWarning[] };
          setWarnings(wData.warnings ?? []);
        }
      }
    } catch {
      setError("Failed to compute route.");
    } finally {
      setBusy(false);
    }
  }

  function startLiveGps() {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGpsStatus("Browser geolocation is not available on this device.");
      return;
    }
    setLocationMode("live");
    setGpsStatus("Requesting location permission...");
    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const coord: GeoCoord = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        };
        setGpsStatus(`Live GPS active (±${Math.round(pos.coords.accuracy)} m)`);
        if (activeSession?.sessionId) {
          void fetch(
            `/api/ahead/navigation/sessions/${encodeURIComponent(activeSession.sessionId)}`,
            {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                position: coord,
                headingDeg: pos.coords.heading ?? 0,
              }),
            }
          ).then(async (r) => {
            if (r.ok) {
              const d = (await r.json()) as {
                session: DriverRouteSession;
                warnings: DriverRouteWarning[];
              };
              setActiveSession(d.session);
              setWarnings(d.warnings ?? []);
            }
          });
        }
      },
      (err) => {
        setGpsStatus(
          err.code === 1
            ? "Location permission denied. You can retry or switch to Simulation mode."
            : "Location temporarily unavailable. Simulation mode remains available."
        );
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 }
    );
    gpsWatchRef.current = watchId;
  }

  function stopLiveGps() {
    if (gpsWatchRef.current !== null && typeof navigator !== "undefined" && navigator.geolocation) {
      navigator.geolocation.clearWatch(gpsWatchRef.current);
      gpsWatchRef.current = null;
    }
    setGpsStatus("Live location sharing stopped.");
    setLocationMode("simulation");
  }

  async function handleRunDemo() {
    setBusy(true);
    setError(null);
    setLocationMode("simulation");
    try {
      const res = await fetch("/api/ahead/demo/runs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scenarioId: "fog_and_traffic_slowdown",
          idempotencyKey: `driver-demo-${Date.now()}`,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Could not start demo.");
        return;
      }
      await syncFromServer();
    } catch {
      setError("Network error while starting demo. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSimControl(action: "pause" | "resume" | "stop" | "reset") {
    if (!activeRun) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/ahead/demo/runs/${encodeURIComponent(activeRun.simulationRunId)}/${action}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        }
      );
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error ?? `Action "${action}" failed (HTTP ${res.status}).`);
        return;
      }
      await syncFromServer();
    } catch {
      setError(`Could not reach server to ${action} simulation. Please retry.`);
    } finally {
      setBusy(false);
    }
  }

  async function handleAcknowledge(warningId: string) {
    try {
      await fetch("/api/ahead/navigation/warnings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ warningId }),
      });
      await syncFromServer();
    } catch {
      setError("Could not acknowledge warning. Please retry.");
    }
  }

  const displayedRoutePath: GeoCoord[] =
    locationMode === "simulation" && activeSession?.routePath?.length
      ? activeSession.routePath
      : routeResult
      ? routeResult.coordinates.map(([lat, lng]) => ({ lat, lng }))
      : [];

  const activeWarnings = warnings.filter((w) => w.status === "published");
  const isSimulated = locationMode === "simulation";

  return (
    <div className="min-h-screen bg-[#061120] text-white flex flex-col">
      {/* Top Bar */}
      <header className="border-b border-slate-800 bg-[#0b1d33] px-5 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-[#6ea0ff]">
                AHEAD Driver Navigation
              </span>
              <span
                className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${
                  isSimulated
                    ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                    : "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                }`}
              >
                {isSimulated ? "SIMULATION MODE" : "LIVE GPS MODE"}
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              {connMode === "sse" ? "Live SSE stream connected" : "Periodic polling fallback"} ·
              NH-XX Highway Corridor
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => setVoiceEnabled((v) => !v)}
            className={`rounded border px-3 py-1.5 font-medium transition ${
              voiceEnabled
                ? "border-emerald-500/60 bg-emerald-500/20 text-emerald-200"
                : "border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800"
            }`}
          >
            {voiceEnabled ? "Voice Alerts: ON" : "Voice Alerts: OFF"}
          </button>
          <button
            type="button"
            onClick={() => setShowTrace((v) => !v)}
            className="rounded border border-slate-700 bg-slate-900 px-3 py-1.5 font-medium text-slate-200 hover:bg-slate-800"
          >
            {showTrace ? "Hide System Trace" : "How AHEAD Works"}
          </button>
          <Link
            href="/dashboard"
            className="rounded border border-slate-700 px-3 py-1.5 text-slate-200 hover:bg-slate-800"
          >
            Control Room
          </Link>
          <Link href="/" className="text-slate-400 hover:text-white px-2">
            Landing
          </Link>
        </div>
      </header>

      <main className="flex-1 p-4 md:p-6 max-w-7xl w-full mx-auto space-y-5">
        {/* Destination Search & Location Mode Bar */}
        <section className="rounded-xl border border-slate-800 bg-[#0b1d33] p-4 space-y-3">
          <div className="flex flex-wrap items-center gap-3 justify-between">
            <form onSubmit={handleSearch} className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onFocus={() => {
                  if (suggestions.length === 0) {
                    void fetch("/api/ahead/map/search?q=")
                      .then((r) => (r.ok ? r.json() : null))
                      .then((d: { results?: MapSearchResult[] } | null) => {
                        if (d?.results) setSuggestions(d.results);
                      });
                  }
                }}
                placeholder="Search destination (e.g. KM 36 Interchange, KM 46 Exit)..."
                aria-label="Destination search"
                className="flex-1 min-w-[200px] rounded-md border border-slate-700 bg-[#071324] px-3 py-2 text-xs text-white placeholder-slate-400 focus:border-[#6ea0ff] focus:outline-none"
              />
              <button
                type="submit"
                disabled={searching}
                className="rounded-md bg-[#2457d6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1b44ab] disabled:opacity-50"
              >
                {searching ? "Searching..." : "Find Route"}
              </button>
            </form>

            <div className="flex flex-wrap items-center gap-2">
              {locationMode === "simulation" ? (
                <button
                  type="button"
                  onClick={startLiveGps}
                  className="rounded-md border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800"
                >
                  Use My Location (Opt-In)
                </button>
              ) : (
                <button
                  type="button"
                  onClick={stopLiveGps}
                  className="rounded-md border border-red-500/50 bg-red-500/20 px-3 py-2 text-xs font-medium text-red-200 hover:bg-red-500/30"
                >
                  Stop Sharing Location
                </button>
              )}

              <button
                type="button"
                disabled={busy}
                onClick={() => void handleRunDemo()}
                className="rounded-md bg-amber-500 px-4 py-2 text-xs font-bold uppercase tracking-wide text-slate-950 hover:bg-amber-400 disabled:opacity-50"
              >
                {busy ? "Starting..." : "Run Live Demo"}
              </button>
            </div>
          </div>

          {suggestions.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {suggestions.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => void handleSelectDestination(s)}
                  className="rounded-md border border-slate-700 bg-[#071324] px-3 py-1.5 text-left text-xs text-slate-100 hover:border-[#6ea0ff]"
                >
                  <span className="font-semibold">{s.label}</span>
                  <span className="ml-1.5 text-[10px] text-slate-400">({s.sublabel})</span>
                </button>
              ))}
            </div>
          )}

          {gpsStatus && <p className="text-[11px] text-sky-300">{gpsStatus}</p>}
          {routeWarningMsg && (
            <p className="text-[11px] text-amber-300">{routeWarningMsg}</p>
          )}
          {error && (
            <p role="alert" className="text-xs text-red-300">
              {error}
            </p>
          )}

          {/* Active Simulation Controls Bar */}
          {activeRun && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-2.5 text-xs">
              <div className="flex flex-wrap items-center gap-2 text-slate-300">
                <span className="rounded bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-300">
                  {activeRun.status}
                </span>
                <span className="font-mono text-[11px]">{activeRun.simulationRunId}</span>
                <span className="text-slate-400">
                  {activeRun.simulationTimeSeconds.toFixed(1)}s / {activeRun.durationSeconds}s
                </span>
                <span className="text-slate-400">
                  · {activeRun.currentSegmentId} ({activeRun.currentDirection})
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                {activeRun.status === "running" && (
                  <button
                    type="button"
                    onClick={() => void handleSimControl("pause")}
                    className="rounded border border-slate-600 px-2.5 py-1 text-[11px] hover:bg-slate-800"
                  >
                    Pause
                  </button>
                )}
                {activeRun.status === "paused" && (
                  <button
                    type="button"
                    onClick={() => void handleSimControl("resume")}
                    className="rounded border border-emerald-500/50 px-2.5 py-1 text-[11px] text-emerald-300 hover:bg-emerald-500/10"
                  >
                    Resume
                  </button>
                )}
                {(activeRun.status === "running" || activeRun.status === "paused") && (
                  <button
                    type="button"
                    onClick={() => void handleSimControl("stop")}
                    className="rounded border border-red-500/50 px-2.5 py-1 text-[11px] text-red-300 hover:bg-red-500/10"
                  >
                    Stop
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleSimControl("reset")}
                  className="rounded border border-slate-600 px-2.5 py-1 text-[11px] hover:bg-slate-800"
                >
                  Replay
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Map + Active Warnings Panel */}
        <div className="grid gap-5 lg:grid-cols-12">
          <div className="lg:col-span-8 space-y-3">
            <CorridorVectorMap
              zones={initialZones}
              segments={initialSegments}
              cameras={initialCameras}
              hazards={hazards}
              warnings={warnings}
              routePath={displayedRoutePath}
              vehiclePosition={activeSession?.currentPosition ?? activeRun?.currentPosition ?? null}
              vehicleHeadingDeg={activeSession?.currentHeadingDeg ?? activeRun?.currentHeadingDeg ?? 145}
              destination={
                activeSession?.destination ??
                (selectedDest ? { lat: selectedDest.lat, lng: selectedDest.lng } : null)
              }
              destinationLabel={activeSession?.destinationLabel ?? selectedDest?.label}
              isSimulated={isSimulated}
              darkTheme
            />

            {/* Route Summary Strip */}
            {(activeSession || routeResult) && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#0b1d33] px-4 py-3 text-xs">
                <div>
                  <span className="text-slate-400">Active Route: </span>
                  <strong className="text-white">
                    {activeSession?.originLabel ?? "Origin"} →{" "}
                    {activeSession?.destinationLabel ?? selectedDest?.label ?? "Destination"}
                  </strong>
                </div>
                <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] text-slate-300">
                  {activeSession?.distanceMeters !== null &&
                    activeSession?.distanceMeters !== undefined && (
                      <span>{(activeSession.distanceMeters / 1000).toFixed(1)} km</span>
                    )}
                  {activeSession?.durationSeconds !== null &&
                    activeSession?.durationSeconds !== undefined && (
                      <span>~{Math.round(activeSession.durationSeconds / 60)} min</span>
                    )}
                  <span className="rounded bg-blue-500/20 px-2 py-0.5 text-[#93c5fd]">
                    Match: {activeSession?.routeMatchStatus ?? "pending"}
                  </span>
                  {routeProviderUsed && (
                    <span className="text-slate-400">{routeProviderUsed}</span>
                  )}
                </div>
              </div>
            )}
          </div>

          <aside className="lg:col-span-4 space-y-3" aria-label="Route-aware driver warnings">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Route-Aware Warnings ({activeWarnings.length})
            </h2>

            {activeWarnings.length === 0 ? (
              <div className="rounded-xl border border-slate-800 bg-[#0b1d33] p-5 text-xs text-slate-300 space-y-2">
                <p className="font-semibold text-white">No active route-relevant warnings</p>
                <p className="text-slate-400 leading-relaxed">
                  AHEAD alerts appear only when a fresh, direction-matched hazard lies ahead on
                  your selected route. Missing or stale camera data is treated as unknown, never
                  as a guarantee of a clear road.
                </p>
              </div>
            ) : (
              activeWarnings.map((w) => (
                <article
                  key={w.warningId}
                  role="status"
                  aria-live="polite"
                  className={`rounded-xl border p-4 space-y-2.5 ${
                    w.severity === "high"
                      ? "border-red-500/60 bg-red-950/30"
                      : "border-amber-500/60 bg-[#0c1c34]"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${
                        w.severity === "high"
                          ? "bg-red-500/25 text-red-200"
                          : "bg-amber-500/20 text-amber-300"
                      }`}
                    >
                      {w.hazardCategory.replaceAll("_", " ")} · {w.highwayCode}
                    </span>
                    <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-200">
                      {w.isSimulated ? "SIMULATION" : "APPROVED LIVE"}
                    </span>
                  </div>

                  <div>
                    <p className="text-[11px] font-medium text-[#6ea0ff]">
                      {w.segmentName} · {w.direction}
                      {w.distanceAheadMeters !== null
                        ? ` · ${(w.distanceAheadMeters / 1000).toFixed(2)} km ahead`
                        : " · Ahead on route"}
                    </p>
                    <h3 className="mt-1 text-sm font-semibold text-white">{w.headline}</h3>
                  </div>

                  <p className="text-xs leading-relaxed text-slate-200">{w.message}</p>
                  <p className="text-xs font-medium text-emerald-300">{w.recommendedAction}</p>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-2 text-[10px] text-slate-400">
                    <span>
                      Freshness: {w.freshness} · Conf: {w.confidence.toFixed(2)} ·{" "}
                      {w.deliveryStatus}
                    </span>
                    {!w.acknowledgedAt && (
                      <button
                        type="button"
                        onClick={() => void handleAcknowledge(w.warningId)}
                        className="rounded border border-slate-600 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-slate-800"
                      >
                        Acknowledge
                      </button>
                    )}
                  </div>
                </article>
              ))
            )}

            {/* Published Advisories from Existing RDS Layer */}
            {publishedWarnings.length > 0 && activeWarnings.length === 0 && (
              <div className="space-y-2 pt-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Published Corridor Advisories (RDS)
                </p>
                {publishedWarnings.map((pw) => (
                  <div
                    key={pw.id}
                    className="rounded-xl border border-slate-800 bg-[#0b1d33] p-4 text-xs space-y-1"
                  >
                    <p className="font-semibold text-amber-300">{pw.headline}</p>
                    <p className="text-slate-300">{pw.recommendedAction}</p>
                    <p className="text-[10px] text-slate-400">
                      {pw.segmentName} · {pw.isSimulated ? "Simulated" : "Operator-Approved"}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </aside>
        </div>

        {/* Optional Live System Trace Drawer */}
        {showTrace && (
          <SystemTracePanel
            trace={trace}
            simulationRunId={activeRun?.simulationRunId ?? null}
            darkTheme
          />
        )}
      </main>
    </div>
  );
}
