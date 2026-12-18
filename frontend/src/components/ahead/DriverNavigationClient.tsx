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
      return "!";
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
      // keep last state on transient error
    }
  }, [applySnapshot]);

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
        `SYGNAL advisory. ${categoryPhrase} ${distPhrase} ${w.recommendedAction}`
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
            ? "Showing validated NH-XX demo waypoints (Mappls key unconfigured)."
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

  const navStats = useMemo(() => {
    const segs = activeSession?.matchedSegments ?? [];
    const currentSegId = activeRun?.currentSegmentId ?? activeSession?.currentSegmentId ?? null;
    const currentIdx = segs.findIndex((s) => s.segmentId === currentSegId);
    const currentSeg = currentIdx >= 0 ? segs[currentIdx] : segs[0] ?? null;
    const nextSeg = currentIdx >= 0 && currentIdx + 1 < segs.length ? segs[currentIdx + 1] : null;
    const remainingKm = vehiclePos && destCoord ? haversineKm(vehiclePos, destCoord) : null;
    const progressPct =
      activeRun && activeRun.durationSeconds > 0
        ? Math.min(100, Math.round((activeRun.simulationTimeSeconds / activeRun.durationSeconds) * 100))
        : 0;
    const etaMin = remainingKm !== null ? Math.max(1, Math.round((remainingKm / 65) * 60)) : null;
    return { currentSeg, nextSeg, remainingKm, progressPct, etaMin };
  }, [activeSession, activeRun, vehiclePos, destCoord]);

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
  const filteredHazards = useMemo(() => hazards.filter((h) => Boolean(h.rejectionReason)), [hazards]);

  const isSimulated = locationMode === "simulation";
  const isRunning = activeRun?.status === "running";
  const isPaused = activeRun?.status === "paused";

  return (
    <div className="min-h-screen bg-[#f7f5f1] text-[#15120f] flex flex-col">
      {/* Editorial Top Bar — exact match to SYGNAL Hero */}
      <header className="sticky top-0 z-30 border-b border-[#15120f]/10 bg-[#f7f5f1]/95 backdrop-blur px-4 md:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link href="/" className="flex items-center gap-2 text-lg font-bold tracking-wide text-[#15120f]">
            <span className="h-2.5 w-2.5 rounded-full bg-[#e10600]" aria-hidden="true" />
            <span>SYGNAL</span>
            <span className="text-xs font-normal tracking-normal text-[#6b645c]">/ Driver</span>
          </Link>
          <span
            className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
              isSimulated
                ? "bg-[#15120f] text-white"
                : "bg-[#e10600] text-white"
            }`}
          >
            {isSimulated ? "SIMULATION" : "LIVE GPS"}
          </span>
          <span className="hidden sm:inline-flex items-center gap-1.5 text-[11px] font-medium text-[#6b645c]">
            <span
              className={`h-2 w-2 rounded-full ${
                connMode === "sse" ? "bg-[#e10600]" : "bg-[#9c948b]"
              }`}
            />
            {connMode === "sse" ? "Live SSE" : "Polling Sync"}
          </span>
        </div>

        <nav className="flex flex-wrap items-center gap-2 text-xs font-medium">
          <button
            type="button"
            onClick={() => setVoiceEnabled((v) => !v)}
            className={`rounded-full border px-3.5 py-1.5 transition ${
              voiceEnabled
                ? "border-[#e10600] bg-[#e10600] text-white"
                : "border-[#15120f]/20 bg-white text-[#15120f] hover:border-[#15120f]"
            }`}
          >
            {voiceEnabled ? "Voice Alerts ON" : "Voice Alerts"}
          </button>
          <button
            type="button"
            onClick={() => setShowTrace((v) => !v)}
            className={`rounded-full border px-3.5 py-1.5 transition ${
              showTrace
                ? "border-[#15120f] bg-[#15120f] text-white"
                : "border-[#15120f]/20 bg-white text-[#15120f] hover:border-[#15120f]"
            }`}
          >
            How AHEAD Works
          </button>
          <Link
            href="/dashboard/demo"
            className="rounded-full border border-[#15120f]/20 bg-white px-3.5 py-1.5 text-[#15120f] hover:border-[#15120f] transition"
          >
            Control Room
          </Link>
          <Link
            href="/"
            className="px-2 py-1.5 text-[#6b645c] hover:text-[#15120f] transition"
          >
            Landing
          </Link>
        </nav>
      </header>

      {/* Main Workspace */}
      <main className="flex-1 p-3 md:p-5 max-w-[1600px] w-full mx-auto space-y-5">
        {error && (
          <div
            role="alert"
            className="rounded-xl border border-[#e10600]/40 bg-[#fff5f5] px-4 py-2.5 text-xs font-medium text-[#a30500] flex items-center justify-between"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={() => setError(null)}
              className="font-bold underline ml-4"
            >
              Dismiss
            </button>
          </div>
        )}

        <div className="grid gap-4 lg:grid-cols-12 items-stretch">
          {/* Primary Map Workspace */}
          <div className="lg:col-span-8 relative flex flex-col lg:h-[calc(100vh-108px)] min-h-[540px]">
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
              editorialTheme
              fullHeight
            />

            {/* Floating Black Editorial Navigation Instruction Card */}
            {(activeSession || activeRun) && (
              <div className="pointer-events-none absolute top-14 left-3 z-20 max-w-xs sm:max-w-sm rounded-2xl bg-[#15120f] p-4 text-[#f7f5f1] shadow-[0_18px_40px_rgba(21,18,15,0.28)] border border-white/10">
                <div className="flex items-center justify-between gap-3 text-[10px] font-bold uppercase tracking-widest">
                  <span className="text-[#ff5954]">
                    {navStats.currentSeg?.direction ?? activeRun?.currentDirection ?? "Southbound"}
                  </span>
                  <span className="font-mono text-white/75">
                    {navStats.remainingKm !== null ? `${navStats.remainingKm.toFixed(1)} km left` : ""}
                    {navStats.etaMin !== null && isSimulated ? ` · ~${navStats.etaMin} min` : ""}
                  </span>
                </div>
                <p className="mt-1.5 text-sm font-semibold leading-snug text-white">
                  {navStats.nextSeg
                    ? `Proceed toward ${navStats.nextSeg.segmentName}`
                    : activeRun?.status === "completed"
                    ? "Arrived at destination"
                    : `Continue on ${navStats.currentSeg?.segmentName ?? "NH-XX Corridor"}`}
                </p>
                <p className="mt-0.5 text-[11px] text-white/65">
                  To {destLabel ?? "NH-XX South Toll Exit (KM 46)"}
                </p>
                {activeRun && (
                  <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-white/15">
                    <div
                      className="h-full rounded-full bg-[#e10600] transition-all duration-500"
                      style={{ width: `${navStats.progressPct}%` }}
                    />
                  </div>
                )}
              </div>
            )}

            {/* Floating Simulation Control Pill */}
            <div className="absolute bottom-14 sm:bottom-3 right-3 z-20 flex flex-wrap items-center gap-2 rounded-full border border-[#15120f]/15 bg-white/95 px-3 py-2 shadow-[0_14px_34px_rgba(21,18,15,0.14)] backdrop-blur">
              <select
                aria-label="Simulation scenario"
                value={selectedScenarioId}
                onChange={(e) => setSelectedScenarioId(e.target.value)}
                disabled={busy || isRunning}
                className="rounded-full border border-[#15120f]/15 bg-[#f7f5f1] px-3 py-1.5 text-[11px] font-semibold text-[#15120f] focus:border-[#e10600] focus:outline-none"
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
                className="rounded-full bg-[#e10600] px-4 py-1.5 text-[11px] font-bold uppercase tracking-wider text-white transition hover:bg-[#a30500] disabled:opacity-50"
              >
                {busy ? "..." : "Run Live Demo"}
              </button>

              {isRunning && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSimControl("pause")}
                  className="rounded-full border border-[#15120f]/20 bg-white px-3 py-1.5 text-[11px] font-semibold text-[#15120f] hover:border-[#15120f]"
                >
                  Pause
                </button>
              )}
              {isPaused && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSimControl("resume")}
                  className="rounded-full bg-[#15120f] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-black"
                >
                  Resume
                </button>
              )}
              {(isRunning || isPaused) && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSimControl("stop")}
                  className="rounded-full border border-[#e10600]/40 bg-[#fff5f5] px-3 py-1.5 text-[11px] font-semibold text-[#a30500] hover:bg-[#ffe5e5]"
                >
                  Stop
                </button>
              )}
              {activeRun && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSimControl("reset")}
                  className="rounded-full border border-[#15120f]/20 bg-white px-3 py-1.5 text-[11px] font-semibold text-[#15120f] hover:border-[#15120f]"
                >
                  Replay
                </button>
              )}
              {activeRun && (
                <span className="hidden md:inline font-mono text-[10px] font-semibold text-[#6b645c] pr-1">
                  {activeRun.status.toUpperCase()} · {activeRun.simulationTimeSeconds.toFixed(1)}s/
                  {activeRun.durationSeconds}s
                </span>
              )}
            </div>
          </div>

          {/* Right Editorial HUD Column */}
          <aside className="lg:col-span-4 flex flex-col gap-3 lg:h-[calc(100vh-108px)] lg:overflow-y-auto pr-0.5">
            {/* Destination Card */}
            <section className="rounded-2xl border border-[#15120f]/15 bg-white p-4 space-y-3 shadow-[0_6px_20px_rgba(21,18,15,0.04)]">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[11px] font-bold uppercase tracking-widest text-[#15120f]">
                  Destination
                </h2>
                <div className="flex items-center gap-2">
                  {locationMode === "simulation" ? (
                    <button
                      type="button"
                      onClick={startLiveGps}
                      className="rounded-full border border-[#15120f]/20 bg-[#f7f5f1] px-2.5 py-0.5 text-[10px] font-semibold text-[#15120f] hover:border-[#15120f]"
                    >
                      Use Live GPS
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={stopLiveGps}
                      className="rounded-full bg-[#e10600] px-2.5 py-0.5 text-[10px] font-bold text-white"
                    >
                      Stop GPS
                    </button>
                  )}
                  {(selectedDest || routeResult) && (
                    <button
                      type="button"
                      onClick={handleClearRoute}
                      className="text-[10px] font-semibold text-[#6b645c] hover:text-[#e10600]"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>

              <form onSubmit={handleSearch} className="flex gap-2">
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
                  className="flex-1 min-w-0 rounded-full border border-[#15120f]/20 bg-[#f7f5f1] px-4 py-2 text-xs text-[#15120f] placeholder-[#8b8278] focus:border-[#e10600] focus:bg-white focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={searching}
                  className="rounded-full bg-[#15120f] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#e10600] disabled:opacity-50"
                >
                  {searching ? "..." : "Route"}
                </button>
              </form>

              {suggestions.length > 0 && (
                <div className="max-h-40 overflow-y-auto space-y-1.5">
                  {suggestions.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => void handleSelectDestination(s)}
                      className="w-full rounded-xl border border-[#15120f]/10 bg-[#f7f5f1] px-3 py-2 text-left text-xs text-[#15120f] transition hover:border-[#e10600] hover:bg-white"
                    >
                      <p className="font-semibold truncate">{s.label}</p>
                      <p className="text-[10px] text-[#6b645c] truncate">{s.sublabel}</p>
                    </button>
                  ))}
                </div>
              )}

              {gpsStatus && <p className="text-[11px] font-medium text-[#15120f]">{gpsStatus}</p>}
              {routeNote && <p className="text-[10px] text-[#6b645c]">{routeNote}</p>}
            </section>

            {/* Active Warnings Ahead */}
            <section
              aria-label="Active driver warnings"
              className="rounded-2xl border border-[#15120f]/15 bg-white p-4 space-y-3 shadow-[0_6px_20px_rgba(21,18,15,0.04)]"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-[11px] font-bold uppercase tracking-widest text-[#15120f]">
                  Active Hazards Ahead ({activeWarnings.length})
                </h2>
                <span className="text-[10px] font-mono text-[#6b645c]">
                  {formatClockTime(lastAnalyzedAt)}
                </span>
              </div>

              {activeWarnings.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {activeWarnings.map((w) => (
                    <span
                      key={`strip-${w.warningId}`}
                      className="rounded-full bg-[#e10600] px-2.5 py-0.5 text-[10px] font-bold text-white"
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
                <div className="rounded-xl border border-[#15120f]/10 bg-[#f7f5f1] p-4 text-xs space-y-1">
                  <p className="font-bold text-[#15120f]">No active hazards ahead</p>
                  <p className="text-[11px] leading-relaxed text-[#6b645c]">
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
                      className="rounded-xl border-l-4 border-l-[#e10600] border border-[#e10600]/25 bg-[#fff6f5] p-3.5 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#e10600] text-sm font-black text-white">
                            {hazardIcon(w.hazardCategory)}
                          </span>
                          <div>
                            <p className="text-[10px] font-bold uppercase tracking-wider text-[#e10600]">
                              {w.hazardCategory.replaceAll("_", " ")} ·{" "}
                              {w.distanceAheadMeters !== null
                                ? `${(w.distanceAheadMeters / 1000).toFixed(2)} km ahead`
                                : "On route"}
                            </p>
                            <h3 className="text-xs font-bold leading-snug text-[#15120f]">
                              {w.headline}
                            </h3>
                          </div>
                        </div>
                        <span className="shrink-0 rounded-full bg-[#15120f] px-2 py-0.5 text-[9px] font-bold uppercase text-white">
                          {w.isSimulated ? "SIM" : "LIVE"}
                        </span>
                      </div>

                      <p className="text-xs leading-relaxed text-[#2d2722]">{w.message}</p>
                      <p className="text-[11px] font-bold text-[#15120f]">
                        Action: {w.recommendedAction}
                      </p>

                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#e10600]/15 pt-2 text-[10px] text-[#6b645c]">
                        <span>
                          {w.freshness.toUpperCase()} · Conf {w.confidence.toFixed(2)} ·{" "}
                          {formatClockTime(w.observedAt)}
                        </span>
                        {!w.acknowledgedAt ? (
                          <button
                            type="button"
                            onClick={() => void handleAcknowledge(w.warningId)}
                            className="rounded-full bg-[#15120f] px-3 py-1 text-[10px] font-bold text-white transition hover:bg-[#e10600]"
                          >
                            Acknowledge
                          </button>
                        ) : (
                          <span className="font-bold text-[#15120f]">✓ Acknowledged</span>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>

            {/* Delivered & Passed Warnings */}
            {pastWarnings.length > 0 && (
              <section className="rounded-2xl border border-[#15120f]/15 bg-white p-4 space-y-2.5 shadow-[0_6px_20px_rgba(21,18,15,0.04)]">
                <h2 className="text-[11px] font-bold uppercase tracking-widest text-[#6b645c]">
                  Delivered &amp; Passed ({pastWarnings.length})
                </h2>
                <div className="space-y-1.5">
                  {pastWarnings.map((w) => (
                    <div
                      key={w.warningId}
                      className="rounded-xl border border-[#15120f]/10 bg-[#f7f5f1] px-3 py-2.5 text-[11px] space-y-0.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-[#15120f] truncate">{w.headline}</span>
                        <span className="shrink-0 rounded-full bg-[#15120f] px-2 py-0.5 text-[9px] font-bold uppercase text-white">
                          {w.acknowledgedAt ? "Ack" : "Passed"}
                        </span>
                      </div>
                      <p className="text-[10px] text-[#6b645c]">
                        {w.segmentId} ({w.direction}) · {formatClockTime(w.createdAt)} ·{" "}
                        {w.isSimulated ? "SIMULATION" : "LIVE"}
                      </p>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Filtered Out Opposite-Carriageway Hazards */}
            {filteredHazards.length > 0 && (
              <section className="rounded-2xl border border-[#15120f]/15 bg-white p-4 space-y-2.5 shadow-[0_6px_20px_rgba(21,18,15,0.04)]">
                <h2 className="text-[11px] font-bold uppercase tracking-widest text-[#6b645c]">
                  Direction-Filtered ({filteredHazards.length})
                </h2>
                <div className="space-y-1.5">
                  {filteredHazards.map((h) => (
                    <div
                      key={h.hazardId}
                      className="rounded-xl border border-[#15120f]/10 bg-[#f7f5f1] px-3 py-2.5 text-[11px] space-y-0.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-[#15120f] truncate">{h.title}</span>
                        <span className="shrink-0 rounded-full border border-[#15120f]/20 bg-white px-2 py-0.5 text-[9px] font-bold uppercase text-[#15120f]">
                          IGNORED
                        </span>
                      </div>
                      <p className="text-[10px] leading-relaxed text-[#6b645c]">
                        {h.rejectionReason}
                      </p>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Published RDS Advisories fallback */}
            {publishedWarnings.length > 0 && warnings.length === 0 && (
              <section className="rounded-2xl border border-[#15120f]/15 bg-white p-4 space-y-2">
                <h2 className="text-[11px] font-bold uppercase tracking-widest text-[#6b645c]">
                  Published Advisories (RDS)
                </h2>
                {publishedWarnings.map((pw) => (
                  <div key={pw.id} className="rounded-xl border border-[#15120f]/10 bg-[#f7f5f1] p-3 text-xs space-y-1">
                    <p className="font-bold text-[#15120f]">{pw.headline}</p>
                    <p className="text-[#6b645c] text-[11px]">{pw.recommendedAction}</p>
                  </div>
                ))}
              </section>
            )}
          </aside>
        </div>

        {/* Toggleable Live System Trace */}
        {showTrace && (
          <SystemTracePanel
            trace={trace}
            simulationRunId={activeRun?.simulationRunId ?? null}
            editorialTheme
          />
        )}
      </main>
    </div>
  );
}
