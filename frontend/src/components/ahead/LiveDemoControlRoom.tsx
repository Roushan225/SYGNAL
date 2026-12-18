"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import CorridorVectorMap from "@/components/ahead/CorridorVectorMap";
import SystemTracePanel from "@/components/ahead/SystemTracePanel";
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
      className="rounded-2xl border border-blue-200 bg-gradient-to-br from-white via-blue-50/30 to-slate-50 p-5 md:p-6 shadow-sm space-y-5"
    >
      {/* Header & Controls */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-[#2457d6] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
              Coordinated Simulation
            </span>
            <span className="rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-800">
              SIMULATION ONLY
            </span>
            <span className="rounded-full border border-slate-300 bg-white px-2.5 py-0.5 text-[10px] font-medium text-slate-600">
              Store:{" "}
              {snapshot?.persistenceMode === "rds_postgresql"
                ? "RDS PostgreSQL"
                : "Local Demo Fallback"}
            </span>
            <span
              className={`rounded-full border px-2.5 py-0.5 text-[10px] font-medium ${
                connMode === "sse"
                  ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                  : "border-slate-300 bg-white text-slate-600"
              }`}
            >
              Transport: {connMode === "sse" ? "SSE Live Stream" : "Bounded Polling"}
            </span>
          </div>
          <h2 className="text-xl font-semibold text-[#0b1d33]">
            One-Click End-to-End AHEAD Demo
          </h2>
          <p className="text-xs text-slate-600 max-w-2xl">
            Starts one backend-controlled simulation run shared across the driver map, camera
            observations, hazard correlation, direction-aware route matching, warnings, and
            Live System Trace.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/driver"
            className="rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-[#0b1d33] hover:bg-slate-50"
          >
            Open Driver View →
          </Link>
        </div>
      </div>

      {/* Scenario Selector + Run Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[260px]">
          <label
            htmlFor="ahead-scenario-select"
            className="text-xs font-semibold text-[#0b1d33] whitespace-nowrap"
          >
            Scenario:
          </label>
          <select
            id="ahead-scenario-select"
            value={selectedScenarioId}
            onChange={(e) => setSelectedScenarioId(e.target.value)}
            disabled={busy || isRunning}
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-[#0b1d33] focus:border-[#2457d6] focus:outline-none min-w-[220px]"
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
            className="rounded-md bg-[#2457d6] px-5 py-2 text-xs font-bold uppercase tracking-wide text-white shadow-sm transition hover:bg-[#1b44ab] disabled:opacity-50"
          >
            {busy ? "Starting..." : "Run Live Demo"}
          </button>

          {isRunning && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleAction("pause")}
              className="rounded-md border border-amber-400 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-50"
            >
              Pause
            </button>
          )}
          {isPaused && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleAction("resume")}
              className="rounded-md border border-emerald-400 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
            >
              Resume
            </button>
          )}
          {run && (isRunning || isPaused) && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleAction("stop")}
              className="rounded-md border border-red-300 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50"
            >
              Stop
            </button>
          )}
          {run && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleAction("reset")}
              className="rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-[#0b1d33] hover:bg-slate-100 disabled:opacity-50"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">
          {error}
        </div>
      )}

      {/* Shared Run Status Bar */}
      {run && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2.5">
              <span
                className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${
                  run.status === "running"
                    ? "bg-emerald-100 text-emerald-800"
                    : run.status === "paused"
                    ? "bg-amber-100 text-amber-800"
                    : run.status === "completed"
                    ? "bg-blue-100 text-[#2457d6]"
                    : "bg-slate-200 text-slate-700"
                }`}
              >
                {run.status}
              </span>
              <span className="font-mono text-[#0b1d33]">Run ID: {run.simulationRunId}</span>
              <span className="text-slate-500">
                Segment: <strong>{run.currentSegmentId ?? "—"}</strong> ({run.currentDirection ?? "—"})
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] text-slate-600">
              <span>
                Clock: {run.simulationTimeSeconds.toFixed(1)}s / {run.durationSeconds}s
              </span>
              <span>Obs: {run.observationCount}</span>
              <span>Hazards: {run.hazardCount}</span>
              <span>Warnings: {run.warningCount}</span>
            </div>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-[#2457d6] transition-all duration-300"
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
              onSelectHazard={setSelectedHazard}
            />
          )}

          {/* Correlated Hazards & Approval Gate */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Correlated Hazards ({snapshot?.allHazards.length ?? 0})
              </h3>
              <span className="text-[10px] text-slate-500">
                Real hazards require human approval; simulated runs auto-dispatch
              </span>
            </div>

            {(!snapshot || snapshot.allHazards.length === 0) ? (
              <p className="text-xs text-slate-500">
                No hazards created yet. Start the simulation above to observe detection,
                correlation, and directional filtering.
              </p>
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                {snapshot.allHazards.map((haz) => {
                  const isHighlighted = selectedHazard?.hazardId === haz.hazardId;
                  return (
                    <div
                      key={haz.hazardId}
                      className={`rounded-lg border p-3 text-xs space-y-1.5 ${
                        isHighlighted
                          ? "border-[#2457d6] bg-blue-50/40"
                          : "border-slate-200 bg-slate-50/60"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-[#0b1d33]">{haz.title}</span>
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                              haz.isSimulated
                                ? "bg-amber-100 text-amber-800"
                                : "bg-blue-100 text-[#2457d6]"
                            }`}
                          >
                            {haz.isSimulated ? "SIMULATION" : "LIVE"}
                          </span>
                          <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-700">
                            {haz.status.replaceAll("_", " ")}
                          </span>
                        </div>
                      </div>
                      <p className="text-slate-600">{haz.summary}</p>
                      {haz.rejectionReason && (
                        <p className="rounded bg-slate-200/70 px-2 py-1 text-[11px] font-medium text-slate-700">
                          Filtered out: {haz.rejectionReason}
                        </p>
                      )}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[10px] font-mono text-slate-500">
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
                              className="rounded bg-emerald-600 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-emerald-700"
                            >
                              Approve &amp; Dispatch
                            </button>
                          )}
                          {haz.status !== "resolved" && haz.status !== "dismissed" && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleHazardDecision(haz.hazardId, "resolve")}
                              className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-700 hover:bg-slate-100"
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
          />
        </div>
      </div>

      {/* Dispatched Driver Warnings Summary */}
      {snapshot && snapshot.warnings.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2.5">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Route-Relevant Driver Warnings Dispatched ({snapshot.warnings.length})
          </h3>
          <div className="grid gap-2.5 md:grid-cols-2">
            {snapshot.warnings.map((w) => (
              <div
                key={w.warningId}
                className="rounded-lg border border-amber-300 bg-amber-50/60 p-3 text-xs space-y-1"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-[#0b1d33]">{w.headline}</span>
                  <span className="rounded bg-amber-200/70 px-1.5 py-0.5 text-[10px] font-bold uppercase text-amber-900">
                    {w.deliveryStatus}
                  </span>
                </div>
                <p className="text-slate-700">{w.message}</p>
                <p className="text-[10px] font-mono text-slate-600">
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
    </section>
  );
}
