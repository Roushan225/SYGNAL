"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import CorridorVectorMap from "@/components/ahead/CorridorVectorMap";
import SystemTracePanel from "@/components/ahead/SystemTracePanel";
import type { SafeStop } from "@/lib/ahead/map-provider";
import type {
  Camera,
  CameraSignalObservation,
  DriverRouteSession,
  DriverRouteWarning,
  HazardCandidateRecord,
  RoadSegment,
  SimulationRun,
  SimulationScenario,
  SystemTraceEvent,
  Zone,
} from "@/lib/ahead/types";

interface DemoSnapshot {
  activeRun: SimulationRun | null;
  session: DriverRouteSession | null;
  observations: CameraSignalObservation[];
  hazards: HazardCandidateRecord[];
  allHazards: HazardCandidateRecord[];
  warnings: DriverRouteWarning[];
  trace: SystemTraceEvent[];
  persistenceMode: "rds_postgresql" | "local_memory_fallback";
  delivery: { transport: "sse" | "polling"; activeSubscribers: number };
  topology: {
    zones: Zone[];
    segments: RoadSegment[];
    cameras: Camera[];
  };
}

export default function LiveDemoControlRoom() {
  const [scenarios, setScenarios] = useState<SimulationScenario[]>([]);
  const [selectedScenarioId, setSelectedScenarioId] = useState("fog_and_traffic_slowdown");
  const [snapshot, setSnapshot] = useState<DemoSnapshot | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [connMode, setConnMode] = useState<"connecting" | "sse" | "polling">("connecting");
  const [selectedHazard, setSelectedHazard] = useState<HazardCandidateRecord | null>(null);
  const [safeStops, setSafeStops] = useState<SafeStop[]>([]);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const loadSnapshot = useCallback(async () => {
    try {
      const res = await fetch("/api/ahead/demo/runs", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as DemoSnapshot;
      setSnapshot(data);
    } catch {
      // Transient fetch failure handled gracefully
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/ahead/demo/scenarios", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { scenarios?: SimulationScenario[] } | null) => {
        if (!cancelled && d?.scenarios && d.scenarios.length > 0) {
          setScenarios(d.scenarios);
        }
      })
      .catch(() => {});
    fetch("/api/ahead/demo/runs", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: DemoSnapshot | null) => {
        if (!cancelled && data) setSnapshot(data);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  // Load demo safe pull-over stops when active warnings include fog/queue/cluster hazards
  const stopTriggerPos = snapshot?.activeRun?.currentPosition ?? null;
  const hasDiversionHazard = Boolean(
    snapshot?.warnings.some((w) =>
      ["fog_advisory", "possible_queue", "potential_cluster", "confirmed_incident"].includes(
        w.hazardCategory
      )
    )
  );
  const stopKey =
    stopTriggerPos && hasDiversionHazard
      ? `${stopTriggerPos.lat.toFixed(2)},${stopTriggerPos.lng.toFixed(2)}`
      : "";

  useEffect(() => {
    if (!stopKey || !stopTriggerPos) return;
    let cancelled = false;
    fetch(
      `/api/ahead/safety/stops?lat=${stopTriggerPos.lat}&lng=${stopTriggerPos.lng}&demo=true`,
      { cache: "no-store" }
    )
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { stops?: SafeStop[] } | null) => {
        if (!cancelled && d?.stops) setSafeStops(d.stops);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stopKey]);

  // Real-time SSE stream with bounded polling fallback & coalesced refresh
  useEffect(() => {
    let closed = false;
    let es: EventSource | null = null;
    let refreshTimer: ReturnType<typeof setTimeout> | null = null;

    const scheduleRefresh = () => {
      if (closed || refreshTimer) return;
      refreshTimer = setTimeout(() => {
        refreshTimer = null;
        if (!closed) void loadSnapshot();
      }, 400);
    };

    const startPolling = () => {
      setConnMode("polling");
      if (pollRef.current) return;
      pollRef.current = setInterval(() => {
        if (!closed) void loadSnapshot();
      }, 2000);
    };

    try {
      es = new EventSource("/api/ahead/delivery/stream?channels=admin:global");
      es.onopen = () => {
        if (!closed) {
          setConnMode("sse");
          if (pollRef.current) {
            clearInterval(pollRef.current);
            pollRef.current = null;
          }
        }
      };
      es.onmessage = () => {
        scheduleRefresh();
      };
      es.onerror = () => {
        if (!closed) startPolling();
      };
    } catch {
      startPolling();
    }

    return () => {
      closed = true;
      es?.close();
      if (refreshTimer) clearTimeout(refreshTimer);
      if (pollRef.current) {
        clearInterval(pollRef.current);
        pollRef.current = null;
      }
    };
  }, [loadSnapshot]);

  async function handleStart() {
    setBusy(true);
    setError(null);
    setSelectedHazard(null);
    try {
      const res = await fetch("/api/ahead/demo/runs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scenarioId: selectedScenarioId,
          idempotencyKey: `ui-${selectedScenarioId}-${Date.now()}`,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Failed to start simulation.");
        return;
      }
      await loadSnapshot();
    } catch {
      setError("Network error while starting simulation.");
    } finally {
      setBusy(false);
    }
  }

  async function handleAction(action: "pause" | "resume" | "stop" | "reset") {
    const runId = snapshot?.activeRun?.simulationRunId;
    if (!runId) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/ahead/demo/runs/${encodeURIComponent(runId)}/${action}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scenarioId: selectedScenarioId }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? `Action "${action}" failed.`);
        return;
      }
      await loadSnapshot();
    } finally {
      setBusy(false);
    }
  }

  async function handleHazardDecision(
    hazardId: string,
    decision: "approve" | "dismiss" | "resolve"
  ) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/ahead/hazards/${encodeURIComponent(hazardId)}/decision`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ decision }),
        }
      );
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Decision failed.");
        return;
      }
      await loadSnapshot();
    } finally {
      setBusy(false);
    }
  }

  const run = snapshot?.activeRun ?? null;
  const session = snapshot?.session ?? null;
  const isRunning = run?.status === "running";
  const isPaused = run?.status === "paused";
  const progressPct =
    run && run.durationSeconds > 0
      ? Math.min(100, Math.round((run.simulationTimeSeconds / run.durationSeconds) * 100))
      : 0;

  return (
    <section
      aria-label="Coordinated Live Demo Control Room"
      className="rounded-2xl border border-[#15120f]/15 bg-white p-5 md:p-6 shadow-[0_14px_40px_rgba(21,18,15,0.06)] space-y-5"
    >
      {/* Header & Controls */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#15120f]/10 pb-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-[#e10600] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
              Coordinated Simulation
            </span>
            <span className="rounded-full bg-[#15120f] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
              SIMULATION ONLY
            </span>
            <span className="rounded-full border border-[#15120f]/15 bg-[#f7f5f1] px-2.5 py-0.5 text-[10px] font-semibold text-[#15120f]">
              Store:{" "}
              {snapshot?.persistenceMode === "rds_postgresql"
                ? "RDS PostgreSQL"
                : "Local Demo Fallback"}
            </span>
            <span
              className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${
                connMode === "sse"
                  ? "border-[#e10600]/30 bg-[#fff5f5] text-[#a30500]"
                  : "border-[#15120f]/15 bg-[#f7f5f1] text-[#6b645c]"
              }`}
            >
              {connMode === "sse" ? "● SSE Live Stream" : "Bounded Polling"}
            </span>
          </div>
          <h2 className="text-xl md:text-2xl font-bold tracking-tight text-[#15120f]">
            One-Click End-to-End SYGNAL Demo
          </h2>
          <p className="text-xs text-[#6b645c] max-w-2xl leading-relaxed">
            Starts one backend-controlled simulation run shared across the driver map, camera
            observations, hazard correlation, direction-aware route matching, warnings, and
            Live System Trace.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/driver"
            className="rounded-full border border-[#15120f] bg-[#15120f] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#e10600] hover:border-[#e10600]"
          >
            Open Driver View →
          </Link>
        </div>
      </div>

      {/* Scenario Selector + Run Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#15120f]/10 bg-[#f7f5f1] p-4">
        <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[260px]">
          <label
            htmlFor="ahead-scenario-select"
            className="text-xs font-bold uppercase tracking-wider text-[#15120f] whitespace-nowrap"
          >
            Scenario
          </label>
          <select
            id="ahead-scenario-select"
            value={selectedScenarioId}
            onChange={(e) => setSelectedScenarioId(e.target.value)}
            disabled={busy || isRunning}
            className="rounded-full border border-[#15120f]/20 bg-white px-4 py-2 text-xs font-semibold text-[#15120f] focus:border-[#e10600] focus:outline-none min-w-[230px]"
          >
            {scenarios.length === 0 ? (
              <option value="fog_and_traffic_slowdown">Fog + Traffic Slowdown</option>
            ) : (
              scenarios.map((s) => (
                <option key={s.scenarioId} value={s.scenarioId}>
                  {s.name} — {s.tagline}
                </option>
              ))
            )}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleStart()}
            className="rounded-full bg-[#e10600] px-6 py-2.5 text-xs font-bold uppercase tracking-wider text-white shadow-sm transition hover:bg-[#a30500] disabled:opacity-50"
          >
            {busy ? "Starting..." : "Run Live Demo"}
          </button>

          {isRunning && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleAction("pause")}
              className="rounded-full border border-[#15120f]/20 bg-white px-4 py-2 text-xs font-semibold text-[#15120f] hover:border-[#15120f] disabled:opacity-50"
            >
              Pause
            </button>
          )}
          {isPaused && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleAction("resume")}
              className="rounded-full bg-[#15120f] px-4 py-2 text-xs font-semibold text-white hover:bg-black disabled:opacity-50"
            >
              Resume
            </button>
          )}
          {run && (isRunning || isPaused) && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleAction("stop")}
              className="rounded-full border border-[#e10600]/40 bg-[#fff5f5] px-4 py-2 text-xs font-semibold text-[#a30500] hover:bg-[#ffe5e5] disabled:opacity-50"
            >
              Stop
            </button>
          )}
          {run && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleAction("reset")}
              className="rounded-full border border-[#15120f]/20 bg-white px-4 py-2 text-xs font-semibold text-[#15120f] hover:border-[#15120f] disabled:opacity-50"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-[#e10600]/40 bg-[#fff5f5] px-4 py-2.5 text-xs font-medium text-[#a30500]"
        >
          {error}
        </div>
      )}

      {/* Shared Run Status Bar */}
      {run && (
        <div className="rounded-2xl bg-[#15120f] p-4 text-[#f7f5f1] space-y-2.5 shadow-[0_12px_28px_rgba(21,18,15,0.18)]">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2.5">
              <span
                className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                  run.status === "running"
                    ? "bg-[#e10600] text-white"
                    : "bg-white/15 text-white"
                }`}
              >
                {run.status}
              </span>
              <span className="font-mono text-white">Run ID: {run.simulationRunId}</span>
              <span className="text-white/70">
                Segment: <strong className="text-white">{run.currentSegmentId ?? "—"}</strong> (
                {run.currentDirection ?? "—"})
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] text-white/80">
              <span>
                Clock: {run.simulationTimeSeconds.toFixed(1)}s / {run.durationSeconds}s
              </span>
              <span>Obs: {run.observationCount}</span>
              <span>Hazards: {run.hazardCount}</span>
              <span>Warnings: {run.warningCount}</span>
            </div>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/15">
            <div
              className="h-full rounded-full bg-[#e10600] transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      )}

      {/* Map + Live System Trace */}
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="lg:col-span-7 space-y-4">
          {snapshot?.topology && (
            <CorridorVectorMap
              zones={snapshot.topology.zones}
              segments={snapshot.topology.segments}
              cameras={snapshot.topology.cameras}
              hazards={snapshot.hazards}
              warnings={snapshot.warnings}
              routePath={session?.routePath ?? []}
              vehiclePosition={run?.currentPosition ?? null}
              vehicleHeadingDeg={run?.currentHeadingDeg ?? 145}
              vehicleLabel={
                run
                  ? `${run.currentSegmentId ?? "NH-XX"} · ${run.currentDirection ?? "SB"}`
                  : undefined
              }
              destination={session?.destination ?? null}
              destinationLabel={session?.destinationLabel}
              isSimulated
              editorialTheme
              onSelectHazard={setSelectedHazard}
            />
          )}

          {/* Correlated Hazards & Approval Gate */}
          <div className="rounded-2xl border border-[#15120f]/15 bg-white p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-[11px] font-bold uppercase tracking-widest text-[#15120f]">
                Correlated Hazards ({snapshot?.allHazards.length ?? 0})
              </h3>
              <span className="text-[10px] text-[#6b645c]">
                Real hazards require human approval; simulated runs auto-dispatch
              </span>
            </div>

            {!snapshot || snapshot.allHazards.length === 0 ? (
              <p className="text-xs text-[#6b645c] rounded-xl bg-[#f7f5f1] p-4">
                No hazards created yet. Click <strong>Run Live Demo</strong> to observe detection,
                correlation, and directional filtering.
              </p>
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                {snapshot.allHazards.map((haz) => {
                  const isHighlighted = selectedHazard?.hazardId === haz.hazardId;
                  return (
                    <div
                      key={haz.hazardId}
                      className={`rounded-xl border p-3.5 text-xs space-y-1.5 ${
                        isHighlighted
                          ? "border-[#e10600] bg-[#fff5f5]"
                          : "border-[#15120f]/10 bg-[#f7f5f1]"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-[#15120f]">{haz.title}</span>
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[9px] font-bold uppercase ${
                              haz.isSimulated
                                ? "bg-[#15120f] text-white"
                                : "bg-[#e10600] text-white"
                            }`}
                          >
                            {haz.isSimulated ? "SIMULATION" : "LIVE"}
                          </span>
                          <span className="rounded-full border border-[#15120f]/15 bg-white px-2 py-0.5 text-[9px] font-bold uppercase text-[#15120f]">
                            {haz.status.replaceAll("_", " ")}
                          </span>
                        </div>
                      </div>
                      <p className="text-[#3a342e]">{haz.summary}</p>
                      {haz.rejectionReason && (
                        <p className="rounded-lg border border-[#15120f]/15 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#15120f]">
                          Filtered out: {haz.rejectionReason}
                        </p>
                      )}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[10px] font-mono text-[#6b645c]">
                        <span>
                          {haz.segmentId} ({haz.direction}) · {haz.observationCount} obs · conf{" "}
                          {haz.confidence.toFixed(2)}
                        </span>
                        <div className="flex items-center gap-1.5 font-sans">
                          {haz.status === "pending_operator_review" && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleHazardDecision(haz.hazardId, "approve")}
                              className="rounded-full bg-[#e10600] px-3 py-1 text-[10px] font-bold text-white hover:bg-[#a30500]"
                            >
                              Approve &amp; Dispatch
                            </button>
                          )}
                          {haz.status !== "resolved" && haz.status !== "dismissed" && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleHazardDecision(haz.hazardId, "resolve")}
                              className="rounded-full border border-[#15120f]/20 bg-white px-3 py-1 text-[10px] font-semibold text-[#15120f] hover:border-[#15120f]"
                            >
                              Resolve
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <div className="lg:col-span-5">
          <SystemTracePanel
            trace={snapshot?.trace ?? []}
            simulationRunId={run?.simulationRunId ?? null}
            editorialTheme
          />
        </div>
      </div>

      {/* Dispatched Driver Warnings Summary */}
      {snapshot && snapshot.warnings.length > 0 && (
        <div className="rounded-2xl border border-[#15120f]/15 bg-white p-4 space-y-3">
          <h3 className="text-[11px] font-bold uppercase tracking-widest text-[#15120f]">
            Route-Relevant Driver Warnings Dispatched ({snapshot.warnings.length})
          </h3>
          <div className="grid gap-2.5 md:grid-cols-2">
            {snapshot.warnings.map((w) => (
              <div
                key={w.warningId}
                className="rounded-xl border-l-4 border-l-[#e10600] border border-[#e10600]/25 bg-[#fff6f5] p-3.5 text-xs space-y-1"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-[#15120f]">{w.headline}</span>
                  <span className="rounded-full bg-[#15120f] px-2 py-0.5 text-[9px] font-bold uppercase text-white">
                    {w.deliveryStatus}
                  </span>
                </div>
                <p className="text-[#2d2722]">{w.message}</p>
                <p className="text-[10px] font-mono text-[#6b645c]">
                  {w.segmentId} ({w.direction}) ·{" "}
                  {w.distanceAheadMeters !== null
                    ? `${(w.distanceAheadMeters / 1000).toFixed(2)} km ahead`
                    : w.routeRelevance.replaceAll("_", " ")}{" "}
                  · {w.isSimulated ? "SIMULATION" : "APPROVED LIVE"}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}
      {/* Suggested Safe Pull-Over Stops (Demo Diversion) */}
      {hasDiversionHazard && safeStops.length > 0 && (
        <div className="rounded-2xl border border-[#15120f]/15 bg-white p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-[11px] font-bold uppercase tracking-widest text-[#15120f]">
              Suggested Safe Pull-Over Stops for Approaching Drivers ({safeStops.length})
            </h3>
            <span className="rounded-full bg-[#15120f] px-2.5 py-0.5 text-[9px] font-bold uppercase text-white">
              DEMO · NH-XX SAFE BAYS
            </span>
          </div>
          <div className="grid gap-2.5 md:grid-cols-3">
            {safeStops.slice(0, 3).map((stop) => (
              <div
                key={stop.id}
                className="rounded-xl border border-[#15120f]/10 bg-[#f7f5f1] p-3 text-xs space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-[#15120f] truncate">{stop.name}</span>
                  <span className="shrink-0 font-mono text-[10px] font-bold text-[#e10600]">
                    {(stop.distanceMeters / 1000).toFixed(1)} km
                  </span>
                </div>
                <p className="text-[10px] text-[#6b645c]">
                  {stop.category.replaceAll("_", " ").toUpperCase()} · {stop.subtitle}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
