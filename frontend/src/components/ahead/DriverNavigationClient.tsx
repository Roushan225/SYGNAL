"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
  SimulationScenario,
  SystemTraceEvent,
  Zone,
} from "@/lib/ahead/types";

interface DriverNavigationClientProps {
  publishedWarnings: DriverWarningSummary[];
  initialZones: Zone[];
  initialSegments: RoadSegment[];
  initialCameras: Camera[];
}

interface RunsSnapshot {
  activeRun: SimulationRun | null;
  session: DriverRouteSession | null;
  hazards: HazardCandidateRecord[];
  warnings: DriverRouteWarning[];
  trace: SystemTraceEvent[];
  lastAnalyzedAt?: string | null;
}

function haversineKm(a: GeoCoord, b: GeoCoord): number {
  const R = 6371;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function hazardIcon(category: DriverRouteWarning["hazardCategory"]): string {
  switch (category) {
    case "fog_advisory":
      return "≈";
    case "traffic_slowing":
      return "↘";
    case "possible_queue":
    case "potential_cluster":
      return "⚠";
    case "camera_unavailable":
      return "?";
    default:
      return "!";
  }
}

function formatClockTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleTimeString("en-IN", {
    timeZone: "Asia/Kolkata",
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export default function DriverNavigationClient({
  publishedWarnings,
  initialZones,
  initialSegments,
  initialCameras,
}: DriverNavigationClientProps) {
  const [scenarios, setScenarios] = useState<SimulationScenario[]>([]);
  const [selectedScenarioId, setSelectedScenarioId] = useState("fog_and_traffic_slowdown");

  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<MapSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [selectedDest, setSelectedDest] = useState<MapSearchResult | null>(null);
  const [routeResult, setRouteResult] = useState<MapRouteResult | null>(null);
  const [routeNote, setRouteNote] = useState<string | null>(null);

  const [locationMode, setLocationMode] = useState<"simulation" | "live">("simulation");
  const [gpsStatus, setGpsStatus] = useState<string | null>(null);
  const gpsWatchRef = useRef<number | null>(null);

  const [activeSession, setActiveSession] = useState<DriverRouteSession | null>(null);
  const [activeRun, setActiveRun] = useState<SimulationRun | null>(null);
  const [hazards, setHazards] = useState<HazardCandidateRecord[]>([]);
  const [warnings, setWarnings] = useState<DriverRouteWarning[]>([]);
  const [trace, setTrace] = useState<SystemTraceEvent[]>([]);
  const [lastAnalyzedAt, setLastAnalyzedAt] = useState<string | null>(null);
  const [connMode, setConnMode] = useState<"connecting" | "sse" | "polling">("connecting");

  const [voiceEnabled, setVoiceEnabled] = useState(false);
  const [showTrace, setShowTrace] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const announcedIdsRef = useRef<Set<string>>(new Set());

  const applySnapshot = useCallback(
    (data: RunsSnapshot | null) => {
      if (!data?.activeRun) return;
      setActiveRun(data.activeRun);
      setHazards(data.hazards ?? []);
      setTrace(data.trace ?? []);
      setLastAnalyzedAt(data.lastAnalyzedAt ?? null);
      if (locationMode === "simulation") {
        setActiveSession(data.session ?? null);
        setWarnings(data.warnings ?? []);
      }
    },
    [locationMode]
  );

  const syncFromServer = useCallback(async () => {
    try {
      const res = await fetch("/api/ahead/demo/runs", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as RunsSnapshot;
      applySnapshot(data);
    } catch {
      // Keep last known UI state on transient error
    }
  }, [applySnapshot]);

  // Initial load + scenarios + SSE with coalesced refresh (preserves 017c977 fix)
  useEffect(() => {
    let closed = false;
    let poll: ReturnType<typeof setInterval> | null = null;
    let refreshTimer: ReturnType<typeof setTimeout> | null = null;
    let es: EventSource | null = null;

    fetch("/api/ahead/demo/scenarios", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { scenarios?: SimulationScenario[] } | null) => {
        if (!closed && d?.scenarios?.length) setScenarios(d.scenarios);
      })
      .catch(() => {});

    fetch("/api/ahead/demo/runs", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: RunsSnapshot | null) => {
        if (!closed && data) applySnapshot(data);
      })
      .catch(() => {});

    const scheduleSync = () => {
      if (closed || refreshTimer) return;
      refreshTimer = setTimeout(() => {
        refreshTimer = null;
        if (!closed) void syncFromServer();
      }, 450);
    };

    const startPoll = () => {
      setConnMode("polling");
      if (poll) return;
      poll = setInterval(() => {
        if (!closed) void syncFromServer();
      }, 2200);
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
  }, [applySnapshot, syncFromServer]);

  // Deduplicated optional Web Speech API voice alerts
  useEffect(() => {
    if (!voiceEnabled || typeof window === "undefined" || !("speechSynthesis" in window)) {
      return;
    }
    for (const w of warnings) {
      if (w.status !== "published" || announcedIdsRef.current.has(w.warningId)) continue;
      announcedIdsRef.current.add(w.warningId);
      const distPhrase =
        w.distanceAheadMeters !== null && w.distanceAheadMeters > 200
          ? `${(w.distanceAheadMeters / 1000).toFixed(1)} kilometres ahead. `
          : "ahead. ";
      const categoryPhrase = w.hazardCategory.replaceAll("_", " ");
      const utter = new SpeechSynthesisUtterance(
        `AHEAD advisory. ${categoryPhrase} ${distPhrase} ${w.recommendedAction}`
      );
      utter.rate = 0.96;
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
      const res = await fetch(`/api/ahead/map/search?q=${encodeURIComponent(query.trim())}`);
      const data = (await res.json()) as {
        results?: MapSearchResult[];
        warning?: string;
        providerUsed?: string;
      };
      setSuggestions(data.results ?? []);
      setRouteNote(
        data.warning ??
          (data.providerUsed === "corridor_waypoints"
            ? "Showing validated NH-XX demo corridor waypoints (Mappls key unconfigured)."
            : null)
      );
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
      setRouteNote(data.route.warning ?? null);

      const sessRes = await fetch("/api/ahead/navigation/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          label: locationMode === "live" ? "Live driver" : "Demo driver",
          mode: locationMode,
          originLabel: locationMode === "live" ? "Current GPS" : "NH-XX North Approach (KM 10)",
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
          `/api/ahead/navigation/warnings?sessionId=${encodeURIComponent(sData.session.sessionId)}`
        );
        if (wRes.ok) {
          const wData = (await wRes.json()) as { warnings: DriverRouteWarning[] };
          setWarnings(wData.warnings ?? []);
        }
      }
    } catch {
      setError("Failed to compute route. Please retry.");
    } finally {
      setBusy(false);
    }
  }

  function handleClearRoute() {
    setSelectedDest(null);
    setRouteResult(null);
    setRouteNote(null);
    setQuery("");
    setSuggestions([]);
    if (locationMode === "live") {
      setActiveSession(null);
      setWarnings([]);
    }
  }

  function startLiveGps() {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGpsStatus("Browser geolocation is unavailable on this device.");
      return;
    }
    setLocationMode("live");
    setGpsStatus("Requesting browser location permission...");
    gpsWatchRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const coord: GeoCoord = { lat: pos.coords.latitude, lng: pos.coords.longitude };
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
          )
            .then(async (r) => {
              if (r.ok) {
                const d = (await r.json()) as {
                  session: DriverRouteSession;
                  warnings: DriverRouteWarning[];
                };
                setActiveSession(d.session);
                setWarnings(d.warnings ?? []);
              }
            })
            .catch(() => {});
        }
      },
      (err) => {
        setGpsStatus(
          err.code === 1
            ? "Location permission denied. Switch back to Simulation mode anytime."
            : "Location unavailable. Simulation mode remains ready."
        );
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 }
    );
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
    announcedIdsRef.current.clear();
    try {
      const res = await fetch("/api/ahead/demo/runs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scenarioId: selectedScenarioId,
          idempotencyKey: `driver-${selectedScenarioId}-${Date.now()}`,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? `Failed to start simulation (HTTP ${res.status}).`);
        return;
      }
      await syncFromServer();
    } catch {
      setError("Network error while starting simulation. Please retry.");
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
          body: JSON.stringify({ scenarioId: selectedScenarioId }),
        }
      );
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error ?? `Action "${action}" failed.`);
        return;
      }
      if (action === "reset") announcedIdsRef.current.clear();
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

  const vehiclePos = activeSession?.currentPosition ?? activeRun?.currentPosition ?? null;
  const vehicleHeading = activeSession?.currentHeadingDeg ?? activeRun?.currentHeadingDeg ?? 145;
  const destCoord = useMemo<GeoCoord | null>(
    () =>
      activeSession?.destination ??
      (selectedDest ? { lat: selectedDest.lat, lng: selectedDest.lng } : null),
    [activeSession, selectedDest]
  );
  const destLabel = activeSession?.destinationLabel ?? selectedDest?.label ?? undefined;

  // Derived corridor navigation progression (strictly from real session geometry!)
  const navStats = useMemo(() => {
    const segs = activeSession?.matchedSegments ?? [];
    const currentSegId = activeRun?.currentSegmentId ?? activeSession?.currentSegmentId ?? null;
    const currentIdx = segs.findIndex((s) => s.segmentId === currentSegId);
    const currentSeg = currentIdx >= 0 ? segs[currentIdx] : segs[0] ?? null;
    const nextSeg = currentIdx >= 0 && currentIdx + 1 < segs.length ? segs[currentIdx + 1] : null;
    const remainingKm =
      vehiclePos && destCoord ? haversineKm(vehiclePos, destCoord) : null;
    const progressPct =
      activeRun && activeRun.durationSeconds > 0
        ? Math.min(100, Math.round((activeRun.simulationTimeSeconds / activeRun.durationSeconds) * 100))
        : 0;
    const etaMin =
      remainingKm !== null ? Math.max(1, Math.round((remainingKm / 65) * 60)) : null;
    return { currentSeg, nextSeg, remainingKm, progressPct, etaMin };
  }, [activeSession, activeRun, vehiclePos, destCoord]);

  // Split warnings cleanly so completed runs STILL show passed/acknowledged history + rejected opposite-lane events!
  const activeWarnings = useMemo(
    () =>
      warnings
        .filter((w) => w.status === "published")
        .sort((a, b) => (a.distanceAheadMeters ?? 999999) - (b.distanceAheadMeters ?? 999999)),
    [warnings]
  );
  const pastWarnings = useMemo(
    () => warnings.filter((w) => w.status === "expired" || w.status === "resolved"),
    [warnings]
  );
  const filteredHazards = useMemo(
    () => hazards.filter((h) => Boolean(h.rejectionReason)),
    [hazards]
  );

  const isSimulated = locationMode === "simulation";
  const isRunning = activeRun?.status === "running";
  const isPaused = activeRun?.status === "paused";

  return (
    <div className="min-h-screen bg-[#061120] text-slate-100 flex flex-col">
      {/* Sleek Compact Top Navigation Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-[#091628]/95 backdrop-blur px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <Link href="/" className="text-base font-bold tracking-tight text-white">
            AHEAD
          </Link>
          <span
            className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
              isSimulated
                ? "border border-amber-500/40 bg-amber-500/15 text-amber-300"
                : "border border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
            }`}
          >
            {isSimulated ? "SIMULATION" : "LIVE GPS"}
          </span>
          <span
            className={`hidden sm:inline-flex items-center gap-1.5 text-[11px] ${
              connMode === "sse" ? "text-emerald-400" : "text-slate-400"
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                connMode === "sse" ? "bg-emerald-400" : "bg-amber-400"
              }`}
            />
            {connMode === "sse" ? "Live SSE Connected" : "Polling Sync"}
          </span>
        </div>

        <nav className="flex flex-wrap items-center gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => setVoiceEnabled((v) => !v)}
            className={`rounded-md border px-2.5 py-1.5 font-medium transition ${
              voiceEnabled
                ? "border-emerald-500/60 bg-emerald-500/20 text-emerald-200"
                : "border-slate-700 bg-slate-900/70 text-slate-300 hover:bg-slate-800"
            }`}
          >
            {voiceEnabled ? "Voice: ON" : "Voice: OFF"}
          </button>
          <button
            type="button"
            onClick={() => setShowTrace((v) => !v)}
            className={`rounded-md border px-2.5 py-1.5 font-medium transition ${
              showTrace
                ? "border-blue-500 bg-blue-600 text-white"
                : "border-slate-700 bg-slate-900/70 text-slate-200 hover:bg-slate-800"
            }`}
          >
            How AHEAD Works
          </button>
          <Link
            href="/dashboard/demo"
            className="rounded-md border border-slate-700 bg-slate-900/70 px-2.5 py-1.5 text-slate-200 hover:bg-slate-800"
          >
            Control Room
          </Link>
          <Link
            href="/"
            className="rounded-md px-2.5 py-1.5 text-slate-400 hover:text-white"
          >
            Landing
          </Link>
        </nav>
      </header>

      {/* Main Full-Viewport Navigation Workspace */}
      <main className="flex-1 p-3 md:p-4 max-w-[1600px] w-full mx-auto space-y-4">
        {error && (
          <div
            role="alert"
            className="rounded-lg border border-red-500/50 bg-red-950/60 px-4 py-2 text-xs text-red-200 flex items-center justify-between"
          >
            <span>{error}</span>
            <button type="button" onClick={() => setError(null)} className="text-red-300 hover:text-white">
              Dismiss
            </button>
          </div>
        )}

        <div className="grid gap-3 lg:grid-cols-12 items-stretch">
          {/* Primary Map Workspace (takes majority of viewport) */}
          <div className="lg:col-span-8 relative flex flex-col lg:h-[calc(100vh-92px)] min-h-[540px]">
            <CorridorVectorMap
              zones={initialZones}
              segments={initialSegments}
              cameras={initialCameras}
              hazards={hazards}
              warnings={warnings}
              routePath={displayedRoutePath}
              vehiclePosition={vehiclePos}
              vehicleHeadingDeg={vehicleHeading}
              vehicleLabel={
                activeRun
                  ? `${activeRun.currentSegmentId ?? "NH-XX"} · ${activeRun.currentDirection ?? "SB"}`
                  : undefined
              }
              destination={destCoord}
              destinationLabel={destLabel}
              isSimulated={isSimulated}
              darkTheme
              fullHeight
            />

            {/* Floating Navigation Instruction Panel (top-left of map) */}
            {(activeSession || activeRun) && (
              <div className="pointer-events-none absolute top-14 left-3 z-20 max-w-xs sm:max-w-sm rounded-xl border border-blue-500/40 bg-[#081526]/92 p-3.5 text-white shadow-2xl backdrop-blur">
                <div className="flex items-center justify-between gap-2 text-[10px] font-bold uppercase tracking-wider text-blue-300">
                  <span>{navStats.currentSeg?.direction ?? activeRun?.currentDirection ?? "Southbound"}</span>
                  <span>
                    {navStats.remainingKm !== null ? `${navStats.remainingKm.toFixed(1)} km left` : ""}
                    {navStats.etaMin !== null && isSimulated ? ` · ~${navStats.etaMin} min` : ""}
                  </span>
                </div>
                <p className="mt-1 text-sm font-semibold leading-snug text-white">
                  {navStats.nextSeg
                    ? `Continue toward ${navStats.nextSeg.segmentName}`
                    : activeRun?.status === "completed"
                    ? "Arrived at destination"
                    : `Continue along ${navStats.currentSeg?.segmentName ?? "NH-XX Corridor"}`}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-300">
                  To: {destLabel ?? "NH-XX South Toll Exit (KM 46)"}
                </p>
                {activeRun && (
                  <div className="mt-2 space-y-1">
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                      <div
                        className="h-full rounded-full bg-blue-500 transition-all duration-500"
                        style={{ width: `${navStats.progressPct}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Floating Bottom Simulation Controls Bar */}
            <div className="absolute bottom-14 sm:bottom-3 right-3 z-20 flex flex-wrap items-center gap-2 rounded-xl border border-slate-700/80 bg-[#091628]/95 px-3 py-2 shadow-2xl backdrop-blur">
              <select
                aria-label="Simulation scenario"
                value={selectedScenarioId}
                onChange={(e) => setSelectedScenarioId(e.target.value)}
                disabled={busy || isRunning}
                className="rounded-md border border-slate-700 bg-[#071324] px-2.5 py-1.5 text-[11px] font-medium text-slate-100 focus:border-blue-500 focus:outline-none"
              >
                {scenarios.length === 0 ? (
                  <option value="fog_and_traffic_slowdown">Fog + Traffic Slowdown</option>
                ) : (
                  scenarios.map((s) => (
                    <option key={s.scenarioId} value={s.scenarioId}>
                      {s.name}
                    </option>
                  ))
                )}
              </select>

              <button
                type="button"
                disabled={busy}
                onClick={() => void handleRunDemo()}
                className="rounded-md bg-amber-500 px-3.5 py-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-950 transition hover:bg-amber-400 disabled:opacity-50"
              >
                {busy ? "..." : "Run Live Demo"}
              </button>

              {isRunning && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSimControl("pause")}
                  className="rounded-md border border-slate-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-800"
                >
                  Pause
                </button>
              )}
              {isPaused && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSimControl("resume")}
                  className="rounded-md border border-emerald-500/60 bg-emerald-500/20 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/30"
                >
                  Resume
                </button>
              )}
              {(isRunning || isPaused) && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSimControl("stop")}
                  className="rounded-md border border-red-500/60 bg-red-500/20 px-2.5 py-1.5 text-[11px] font-semibold text-red-200 hover:bg-red-500/30"
                >
                  Stop
                </button>
              )}
              {activeRun && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSimControl("reset")}
                  className="rounded-md border border-slate-600 px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:bg-slate-800"
                >
                  Replay
                </button>
              )}
              {activeRun && (
                <span className="hidden md:inline font-mono text-[10px] text-slate-400 pl-1">
                  {activeRun.status.toUpperCase()} · {activeRun.simulationTimeSeconds.toFixed(1)}s/{activeRun.durationSeconds}s
                </span>
              )}
            </div>
          </div>

          {/* Right Floating Navigation & Hazard Intelligence Column */}
          <aside className="lg:col-span-4 flex flex-col gap-3 lg:h-[calc(100vh-92px)] lg:overflow-y-auto pr-0.5">
            {/* Destination Search & Location Mode */}
            <section className="rounded-xl border border-slate-800 bg-[#0b1d33] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                  Destination
                </h2>
                <div className="flex items-center gap-1.5">
                  {locationMode === "simulation" ? (
                    <button
                      type="button"
                      onClick={startLiveGps}
                      className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] font-medium text-slate-300 hover:bg-slate-800"
                    >
                      Use Live GPS
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={stopLiveGps}
                      className="rounded border border-red-500/50 bg-red-500/20 px-2 py-0.5 text-[10px] font-medium text-red-200"
                    >
                      Stop GPS
                    </button>
                  )}
                  {(selectedDest || routeResult) && (
                    <button
                      type="button"
                      onClick={handleClearRoute}
                      className="text-[10px] text-slate-400 hover:text-white"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>

              <form onSubmit={handleSearch} className="flex gap-1.5">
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
                  placeholder="Enter destination (e.g. KM 36, KM 46)..."
                  aria-label="Destination search"
                  className="flex-1 min-w-0 rounded-lg border border-slate-700 bg-[#071324] px-3 py-2 text-xs text-white placeholder-slate-400 focus:border-blue-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={searching}
                  className="rounded-lg bg-[#2457d6] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1b44ab] disabled:opacity-50"
                >
                  {searching ? "..." : "Route"}
                </button>
              </form>

              {suggestions.length > 0 && (
                <div className="max-h-40 overflow-y-auto space-y-1">
                  {suggestions.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => void handleSelectDestination(s)}
                      className="w-full rounded-md border border-slate-700/80 bg-[#071324] px-2.5 py-1.5 text-left text-xs text-slate-100 hover:border-blue-500"
                    >
                      <p className="font-semibold truncate">{s.label}</p>
                      <p className="text-[10px] text-slate-400 truncate">{s.sublabel}</p>
                    </button>
                  ))}
                </div>
              )}

              {gpsStatus && <p className="text-[11px] text-sky-300">{gpsStatus}</p>}
              {routeNote && <p className="text-[10px] text-amber-300">{routeNote}</p>}
            </section>

            {/* Active Warnings & Upcoming Hazards Strip */}
            <section
              aria-label="Active driver warnings"
              className="rounded-xl border border-slate-800 bg-[#0b1d33] p-3.5 space-y-2.5"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-200">
                  Active Hazards Ahead ({activeWarnings.length})
                </h2>
                <span className="text-[10px] font-mono text-slate-400">
                  Last check: {formatClockTime(lastAnalyzedAt)}
                </span>
              </div>

              {activeWarnings.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {activeWarnings.map((w) => (
                    <span
                      key={`strip-${w.warningId}`}
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        w.severity === "high"
                          ? "bg-red-500/20 text-red-200 border border-red-500/40"
                          : "bg-amber-500/20 text-amber-200 border border-amber-500/40"
                      }`}
                    >
                      {hazardIcon(w.hazardCategory)} {w.hazardCategory.replaceAll("_", " ")} ·{" "}
                      {w.distanceAheadMeters !== null
                        ? `${(w.distanceAheadMeters / 1000).toFixed(1)} km`
                        : "ahead"}
                    </span>
                  ))}
                </div>
              )}

              {activeWarnings.length === 0 ? (
                <div className="rounded-lg border border-slate-800 bg-[#071324] p-3.5 text-xs text-slate-300 space-y-1">
                  <p className="font-semibold text-white">No active hazards ahead right now</p>
                  <p className="text-[11px] leading-relaxed text-slate-400">
                    {activeRun?.status === "completed"
                      ? "Simulation completed — hazards encountered on this journey moved behind the vehicle and appear below."
                      : "Only fresh, direction-matched hazards ahead on your route appear here. Missing camera data is never treated as guaranteed safe."}
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {activeWarnings.map((w) => (
                    <article
                      key={w.warningId}
                      role="status"
                      aria-live="polite"
                      className={`rounded-xl border p-3.5 space-y-2 ${
                        w.severity === "high"
                          ? "border-red-500/60 bg-red-950/35"
                          : "border-amber-500/60 bg-amber-950/20"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span
                            className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-sm font-bold ${
                              w.severity === "high"
                                ? "bg-red-500 text-white"
                                : "bg-amber-500 text-slate-950"
                            }`}
                          >
                            {hazardIcon(w.hazardCategory)}
                          </span>
                          <div>
                            <p className="text-[10px] font-bold uppercase tracking-wide text-amber-300">
                              {w.hazardCategory.replaceAll("_", " ")} ·{" "}
                              {w.distanceAheadMeters !== null
                                ? `${(w.distanceAheadMeters / 1000).toFixed(2)} km ahead`
                                : "On route"}
                            </p>
                            <h3 className="text-xs font-bold leading-snug text-white">
                              {w.headline}
                            </h3>
                          </div>
                        </div>
                        <span className="shrink-0 rounded bg-slate-800 px-1.5 py-0.5 text-[9px] font-bold uppercase text-slate-300">
                          {w.isSimulated ? "SIM" : "LIVE"}
                        </span>
                      </div>

                      <p className="text-xs leading-relaxed text-slate-200">{w.message}</p>
                      <p className="text-[11px] font-semibold text-emerald-300">
                        Action: {w.recommendedAction}
                      </p>

                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-700/60 pt-2 text-[10px] text-slate-400">
                        <span>
                          {w.freshness.toUpperCase()} · Conf {w.confidence.toFixed(2)} ·{" "}
                          {formatClockTime(w.observedAt)}
                        </span>
                        {!w.acknowledgedAt ? (
                          <button
                            type="button"
                            onClick={() => void handleAcknowledge(w.warningId)}
                            className="rounded-md bg-white/10 border border-white/20 px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-white/20"
                          >
                            Acknowledge
                          </button>
                        ) : (
                          <span className="text-emerald-300 font-semibold">✓ Acknowledged</span>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>

            {/* Passed / Cleared Warnings from Current Run (fixes "vanished after complete") */}
            {pastWarnings.length > 0 && (
              <section className="rounded-xl border border-slate-800 bg-[#0b1d33] p-3.5 space-y-2">
                <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Delivered &amp; Passed This Run ({pastWarnings.length})
                </h2>
                <div className="space-y-1.5">
                  {pastWarnings.map((w) => (
                    <div
                      key={w.warningId}
                      className="rounded-lg border border-slate-800 bg-[#071324] px-3 py-2 text-[11px] space-y-0.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-200 truncate">{w.headline}</span>
                        <span className="shrink-0 rounded bg-slate-800 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-slate-400">
                          {w.acknowledgedAt ? "Acknowledged" : "Passed"}
                        </span>
                      </div>
                      <p className="text-[10px] text-slate-400">
                        {w.segmentId} ({w.direction}) · Delivered {formatClockTime(w.createdAt)} ·{" "}
                        {w.isSimulated ? "SIMULATION" : "LIVE"}
                      </p>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Filtered / Rejected Hazards (proves opposite-carriageway rejection!) */}
            {filteredHazards.length > 0 && (
              <section className="rounded-xl border border-slate-800 bg-[#0b1d33] p-3.5 space-y-2">
                <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Filtered Out by Direction Check ({filteredHazards.length})
                </h2>
                <div className="space-y-1.5">
                  {filteredHazards.map((h) => (
                    <div
                      key={h.hazardId}
                      className="rounded-lg border border-slate-700/70 bg-slate-900/60 px-3 py-2 text-[11px] space-y-0.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-300 truncate">{h.title}</span>
                        <span className="shrink-0 rounded bg-slate-800 px-1.5 py-0.5 text-[9px] font-bold uppercase text-sky-300">
                          IGNORED
                        </span>
                      </div>
                      <p className="text-[10px] leading-relaxed text-slate-400">
                        {h.rejectionReason}
                      </p>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Published RDS Advisories fallback */}
            {publishedWarnings.length > 0 && warnings.length === 0 && (
              <section className="rounded-xl border border-slate-800 bg-[#0b1d33] p-3.5 space-y-2">
                <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Published Corridor Advisories (RDS)
                </h2>
                {publishedWarnings.map((pw) => (
                  <div key={pw.id} className="rounded-lg border border-slate-800 bg-[#071324] p-3 text-xs space-y-1">
                    <p className="font-semibold text-amber-300">{pw.headline}</p>
                    <p className="text-slate-300 text-[11px]">{pw.recommendedAction}</p>
                  </div>
                ))}
              </section>
            )}
          </aside>
        </div>

        {/* Toggleable Backend System Trace */}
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
