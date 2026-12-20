"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { formatIstTimestamp } from "@/lib/ahead/format";
import type {
  Camera,
  CorridorSession,
  DevClipMetadata,
  GroqRecommendationItem,
  RecommendationDecision,
  VideoAnalysisJob,
  WeatherObservation,
  Zone,
} from "@/lib/ahead/types";

interface CorridorWorkspaceProps {
  allowedZones: Zone[];
  allowedCameras: Camera[];
  initialZoneId: string;
}

interface CameraStatusRow {
  cameraId: string;
  orderIndex: number;
  jobId: string | null;
  jobStatus: string;
  progressPct: number;
  jobError: string | null;
  results: VideoAnalysisJob["results"] | null;
}

function getCardStateLabel(
  clip: DevClipMetadata | undefined,
  statusRow: CameraStatusRow | undefined
): "NOT UPLOADED" | "UPLOADED" | "PROCESSING" | "COMPLETED" | "FAILED" {
  const st = statusRow?.jobStatus;
  if (st === "queued" || st === "processing") return "PROCESSING";
  if (st === "completed" || st === "completed_with_warnings") return "COMPLETED";
  if (st === "failed") return "FAILED";
  if (clip) return "UPLOADED";
  return "NOT UPLOADED";
}

function stateBadgeClass(state: ReturnType<typeof getCardStateLabel>): string {
  switch (state) {
    case "COMPLETED":
      return "bg-emerald-50 text-emerald-800 border-emerald-200";
    case "PROCESSING":
      return "bg-blue-50 text-[#2457d6] border-blue-200";
    case "UPLOADED":
      return "bg-sky-50 text-sky-800 border-sky-200";
    case "FAILED":
      return "bg-red-50 text-red-800 border-red-200";
    default:
      return "bg-slate-100 text-slate-600 border-slate-300";
  }
}

export default function CorridorWorkspace({
  allowedZones,
  allowedCameras,
  initialZoneId,
}: CorridorWorkspaceProps) {
  const [selectedZoneId, setSelectedZoneId] = useState(initialZoneId);
  const [weather, setWeather] = useState<WeatherObservation | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(false);

  const [session, setSession] = useState<CorridorSession | null>(null);
  const [cameraStatuses, setCameraStatuses] = useState<CameraStatusRow[]>([]);
  const [cameraJobs, setCameraJobs] = useState<Record<string, VideoAnalysisJob | undefined>>({});
  const [clips, setClips] = useState<Record<string, DevClipMetadata | undefined>>({});
  const [uploadingCam, setUploadingCam] = useState<string | null>(null);
  const [runningAnalysis, setRunningAnalysis] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actionFilter, setActionFilter] = useState<
    "all" | "pending" | "in_progress" | "completed" | "dismissed"
  >("all");
  const [operatorNotes, setOperatorNotes] = useState<Record<string, string>>({});
  const [actionErrors, setActionErrors] = useState<Record<string, string>>({});
  const [savingActionId, setSavingActionId] = useState<string | null>(null);

  const zoneCameras = allowedCameras
    .filter((c) => c.zoneId === selectedZoneId)
    .slice(0, 3);

  const fetchCameraStates = useCallback(async (cams: Camera[]) => {
    const entries = await Promise.all(
      cams.map(async (c) => {
        const [clipRes, jobRes] = await Promise.all([
          fetch(`/api/ahead/cameras/${c.id}/clip`).then((r) => (r.ok ? r.json() : { clip: null })).catch(() => ({ clip: null })),
          fetch(`/api/ahead/cameras/${c.id}/analyze`).then((r) => (r.ok ? r.json() : { job: null })).catch(() => ({ job: null })),
        ]);
        return [
          c.id,
          (clipRes as { clip?: DevClipMetadata | null }).clip ?? undefined,
          (jobRes as { job?: VideoAnalysisJob | null }).job ?? undefined,
        ] as const;
      })
    );
    const clipMap: Record<string, DevClipMetadata | undefined> = {};
    const jobMap: Record<string, VideoAnalysisJob | undefined> = {};
    for (const [id, cl, jb] of entries) {
      clipMap[id] = cl;
      jobMap[id] = jb;
    }
    setClips(clipMap);
    setCameraJobs(jobMap);
  }, []);

  const refreshCorridor = useCallback(async (sessionId: string) => {
    const res = await fetch(`/api/ahead/corridors/${encodeURIComponent(sessionId)}`);
    if (!res.ok) return;
    const data = (await res.json()) as {
      session?: CorridorSession;
      cameraStatuses?: CameraStatusRow[];
    };
    if (data.session) setSession(data.session);
    if (data.cameraStatuses) setCameraStatuses(data.cameraStatuses);
  }, []);

  // Load zone weather, clips, camera jobs, and matching corridor session
  useEffect(() => {
    let active = true;

    fetch(`/api/ahead/weather/${encodeURIComponent(selectedZoneId)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { weather?: WeatherObservation } | null) => {
        if (active) setWeather(d?.weather ?? null);
      })
      .catch(() => {});

    const camsForZone = allowedCameras
      .filter((c) => c.zoneId === selectedZoneId)
      .slice(0, 3);
    const expectedIds = camsForZone.map((c) => c.id).join(",");

    Promise.all(
      camsForZone.map(async (c) => {
        const [clipRes, jobRes] = await Promise.all([
          fetch(`/api/ahead/cameras/${c.id}/clip`)
            .then((r) => (r.ok ? r.json() : { clip: null }))
            .catch(() => ({ clip: null })),
          fetch(`/api/ahead/cameras/${c.id}/analyze`)
            .then((r) => (r.ok ? r.json() : { job: null }))
            .catch(() => ({ job: null })),
        ]);
        return [
          c.id,
          (clipRes as { clip?: DevClipMetadata | null }).clip ?? undefined,
          (jobRes as { job?: VideoAnalysisJob | null }).job ?? undefined,
        ] as const;
      })
    ).then((entries) => {
      if (!active) return;
      const clipMap: Record<string, DevClipMetadata | undefined> = {};
      const jobMap: Record<string, VideoAnalysisJob | undefined> = {};
      for (const [id, cl, jb] of entries) {
        clipMap[id] = cl;
        jobMap[id] = jb;
      }
      setClips(clipMap);
      setCameraJobs(jobMap);
    });

    fetch("/api/ahead/corridors")
      .then((r) => (r.ok ? r.json() : { sessions: [] }))
      .then((d: { sessions?: CorridorSession[] }) => {
        if (!active) return;
        const match = (d.sessions ?? []).find(
          (s) =>
            s.zoneId === selectedZoneId &&
            s.cameras.map((c) => c.cameraId).join(",") === expectedIds
        );
        if (match) {
          setSession(match);
          void refreshCorridor(match.sessionId);
        } else {
          setSession(null);
          setCameraStatuses([]);
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [selectedZoneId, allowedCameras, fetchCameraStates, refreshCorridor]);

  // Poll while any camera job is queued/processing
  useEffect(() => {
    const anyRunning = zoneCameras.some((c) => {
      const st = cameraJobs[c.id]?.status;
      return st === "queued" || st === "processing";
    });
    if (!anyRunning) return;
    const timer = setInterval(() => {
      void fetchCameraStates(zoneCameras);
      if (session) void refreshCorridor(session.sessionId);
    }, 1500);
    return () => clearInterval(timer);
  }, [zoneCameras, cameraJobs, session, fetchCameraStates, refreshCorridor]);

  async function ensureSession(): Promise<CorridorSession | null> {
    if (session && session.zoneId === selectedZoneId) return session;
    if (zoneCameras.length < 3) {
      setError("Selected zone does not have 3 cameras configured.");
      return null;
    }
    const zone = allowedZones.find((z) => z.id === selectedZoneId);
    const res = await fetch("/api/ahead/corridors", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: `${zone?.name ?? selectedZoneId} · Corridor Analysis`,
        zoneId: selectedZoneId,
        cameraIds: zoneCameras.map((c) => c.id),
      }),
    });
    const data = (await res.json()) as { session?: CorridorSession; error?: string };
    if (!res.ok || !data.session) {
      setError(data.error ?? "Failed to initialize corridor session.");
      return null;
    }
    setSession(data.session);
    await refreshCorridor(data.session.sessionId);
    return data.session;
  }

  async function handleUploadAndProcess(cameraId: string, file: File) {
    setError(null);
    setUploadingCam(cameraId);
    try {
      const activeSess = await ensureSession();
      if (!activeSess) return;

      const fd = new FormData();
      fd.append("clip", file);
      const upRes = await fetch(`/api/ahead/cameras/${cameraId}/clip`, {
        method: "POST",
        body: fd,
      });
      const upText = await upRes.text();
      let upData: { clip?: DevClipMetadata; error?: string } = {};
      try {
        upData = upText ? (JSON.parse(upText) as { clip?: DevClipMetadata; error?: string }) : {};
      } catch {
        upData = { error: `Unexpected server response (${upRes.status}) during upload.` };
      }
      if (!upRes.ok) {
        setError(upData.error ?? `Upload failed for ${cameraId} (HTTP ${upRes.status})`);
        return;
      }
      if (upData.clip) {
        setClips((prev) => ({ ...prev, [cameraId]: upData.clip }));
      }

      const anRes = await fetch(`/api/ahead/cameras/${cameraId}/analyze`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ recordingTimestamp: new Date().toISOString() }),
      });
      const anText = await anRes.text();
      let anData: { error?: string } = {};
      try {
        anData = anText ? (JSON.parse(anText) as { error?: string }) : {};
      } catch {
        anData = { error: `Unexpected server response (${anRes.status}) starting analysis.` };
      }
      if (!anRes.ok) {
        setError(anData.error ?? `Processing failed to start for ${cameraId}`);
        return;
      }
      await fetchCameraStates(zoneCameras);
      await refreshCorridor(activeSess.sessionId);
    } finally {
      setUploadingCam(null);
    }
  }

  async function handleRetry(cameraId: string) {
    setError(null);
    const activeSess = await ensureSession();
    if (!activeSess) return;
    const res = await fetch(`/api/ahead/cameras/${cameraId}/analyze`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ recordingTimestamp: new Date().toISOString() }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(data.error ?? `Retry failed for ${cameraId}`);
      return;
    }
    await fetchCameraStates(zoneCameras);
    await refreshCorridor(activeSess.sessionId);
  }

  async function handleRefreshWeather() {
    setWeatherLoading(true);
    try {
      const res = await fetch(
        `/api/ahead/weather/${encodeURIComponent(selectedZoneId)}?refresh=1`
      );
      if (res.ok) {
        const d = (await res.json()) as { weather?: WeatherObservation };
        setWeather(d.weather ?? null);
      }
    } finally {
      setWeatherLoading(false);
    }
  }

  async function handleRunCorridorAnalysis() {
    const activeSess = await ensureSession();
    if (!activeSess) return;
    setError(null);
    setRunningAnalysis(true);
    try {
      const res = await fetch(
        `/api/ahead/corridors/${encodeURIComponent(activeSess.sessionId)}`,
        { method: "POST" }
      );
      const data = (await res.json()) as {
        session?: CorridorSession;
        error?: string;
        validationErrors?: string[];
      };
      if (!res.ok) {
        setError(
          data.validationErrors?.join(" ") ||
            data.error ||
            "Corridor analysis failed."
        );
      }
      if (data.session) setSession(data.session);
    } finally {
      setRunningAnalysis(false);
    }
  }

  async function handleDecision(
    recId: string,
    decision: "in_progress" | "completed" | "dismissed"
  ) {
    if (!session) return;
    const note = (operatorNotes[recId] ?? "").trim();
    if (decision === "dismissed" && !note) {
      setActionErrors((prev) => ({
        ...prev,
        [recId]: "Enter a short reason before dismissing this recommendation.",
      }));
      return;
    }
    setActionErrors((prev) => {
      const next = { ...prev };
      delete next[recId];
      return next;
    });
    setSavingActionId(recId);
    try {
      const res = await fetch(
        `/api/ahead/corridors/${encodeURIComponent(session.sessionId)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            recommendationId: recId,
            decision,
            operatorNote: note || undefined,
          }),
        }
      );
      const data = (await res.json()) as { session?: CorridorSession; error?: string };
      if (!res.ok) {
        setActionErrors((prev) => ({
          ...prev,
          [recId]: data.error ?? "Failed to update action status.",
        }));
        return;
      }
      if (data.session) {
        setSession(data.session);
      }
    } finally {
      setSavingActionId(null);
    }
  }

  const completedCount = zoneCameras.filter((cam) => {
    const jb = cameraJobs[cam.id];
    return jb?.status === "completed" || jb?.status === "completed_with_warnings";
  }).length;

  const allThreeReady = completedCount === 3;
  const assessment = session?.groqAssessment ?? null;

  function decisionBadge(decision: RecommendationDecision) {
    switch (decision) {
      case "completed":
      case "approved":
        return { label: "COMPLETED", cls: "bg-emerald-50 text-emerald-800 border-emerald-300" };
      case "in_progress":
      case "escalated":
        return { label: "IN PROGRESS", cls: "bg-blue-50 text-[#2457d6] border-blue-300" };
      case "dismissed":
      case "rejected":
        return { label: "DISMISSED", cls: "bg-rose-50 text-rose-800 border-rose-300" };
      default:
        return { label: "PENDING", cls: "bg-amber-50 text-amber-800 border-amber-300" };
    }
  }

  function isFinalDecision(decision: RecommendationDecision): boolean {
    return (
      decision === "completed" ||
      decision === "dismissed" ||
      decision === "approved" ||
      decision === "rejected"
    );
  }

  const renderRecs = (items: GroqRecommendationItem[]) => {
    const filtered = items.filter((item) => {
      if (actionFilter === "all") return true;
      if (actionFilter === "completed") {
        return item.decision === "completed" || item.decision === "approved";
      }
      if (actionFilter === "in_progress") {
        return item.decision === "in_progress" || item.decision === "escalated";
      }
      if (actionFilter === "dismissed") {
        return item.decision === "dismissed" || item.decision === "rejected";
      }
      return item.decision === "pending";
    });

    return (
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-slate-600">
            <span className="font-semibold text-[#0b1d33]">AI Recommended · Advisory Only:</span>{" "}
            SYGNAL does not dispatch external authorities. Operators track and log actions below.
          </p>
          <div className="flex flex-wrap gap-1.5 text-[11px]">
            {(
              [
                ["all", "All"],
                ["pending", "Pending"],
                ["in_progress", "In Progress"],
                ["completed", "Completed"],
                ["dismissed", "Dismissed"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setActionFilter(key)}
                className={`rounded-full border px-2.5 py-0.5 font-medium transition ${
                  actionFilter === key
                    ? "border-[#2457d6] bg-blue-50 text-[#2457d6]"
                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {filtered.length === 0 ? (
          <p className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs text-slate-500">
            No recommendations match the selected filter.
          </p>
        ) : (
          <div className="space-y-2.5">
            {filtered.map((rec) => {
              const badge = decisionBadge(rec.decision);
              const locked = isFinalDecision(rec.decision);
              return (
                <div
                  key={rec.id}
                  className="rounded-lg border border-slate-200 bg-slate-50/80 p-4 space-y-2.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded bg-indigo-50 border border-indigo-200 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-800">
                          AI Recommended
                        </span>
                        <span className="rounded bg-white border border-slate-200 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-700">
                          {rec.priority}
                        </span>
                      </div>
                      <p className="text-sm font-semibold text-[#0b1d33]">{rec.action}</p>
                    </div>
                    <span
                      className={`rounded border px-2 py-0.5 text-[11px] font-bold uppercase ${badge.cls}`}
                    >
                      {badge.label}
                    </span>
                  </div>

                  <p className="text-xs text-slate-600">
                    <strong>Suggested Team:</strong> {rec.targetAudience}
                    {rec.affectedLocation ? ` · Location: ${rec.affectedLocation}` : ""}
                    {rec.timeframe ? ` · Timeframe: ${rec.timeframe}` : ""}
                  </p>
                  <p className="text-xs text-slate-600">
                    <strong>Supporting Evidence:</strong> {rec.supportingEvidence}
                  </p>

                  {rec.decidedBy && rec.decidedAt && (
                    <div className="rounded border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700">
                      <span className="font-semibold text-[#0b1d33]">Operator-Confirmed:</span>{" "}
                      Marked <strong>{badge.label}</strong> by {rec.decidedBy} at{" "}
                      {formatIstTimestamp(rec.decidedAt)}
                      {rec.operatorNote ? ` · Note/Reason: "${rec.operatorNote}"` : ""}
                    </div>
                  )}

                  {!locked && (
                    <div className="space-y-2 pt-1 border-t border-slate-200/80">
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          value={operatorNotes[rec.id] ?? ""}
                          onChange={(e) =>
                            setOperatorNotes((prev) => ({
                              ...prev,
                              [rec.id]: e.target.value,
                            }))
                          }
                          placeholder="Optional completion note or required dismissal reason..."
                          className="flex-1 min-w-[220px] rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-[#0b1d33] focus:border-[#2457d6] focus:outline-none"
                        />
                        <button
                          type="button"
                          disabled={savingActionId === rec.id}
                          onClick={() => void handleDecision(rec.id, "completed")}
                          className="rounded bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                        >
                          Mark as Done
                        </button>
                        <button
                          type="button"
                          disabled={
                            savingActionId === rec.id || rec.decision === "in_progress"
                          }
                          onClick={() => void handleDecision(rec.id, "in_progress")}
                          className="rounded bg-[#2457d6] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1b44ab] disabled:opacity-50"
                        >
                          In Progress
                        </button>
                        <button
                          type="button"
                          disabled={savingActionId === rec.id}
                          onClick={() => void handleDecision(rec.id, "dismissed")}
                          className="rounded border border-rose-300 bg-white px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                        >
                          Dismiss
                        </button>
                      </div>
                      {actionErrors[rec.id] && (
                        <p className="text-xs font-medium text-rose-700">
                          {actionErrors[rec.id]}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#0b1d33]">
            Corridor Monitoring &amp; Analysis
          </h1>
          <p className="mt-1 text-xs text-slate-600">
            Development Mode: Manual video uploads (structured for future RTSP live streams).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Select highway zone"
            value={selectedZoneId}
            onChange={(e) => {
              setClips({});
              setCameraJobs({});
              setCameraStatuses([]);
              setSession(null);
              setError(null);
              setSelectedZoneId(e.target.value);
            }}
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-[#0b1d33]"
          >
            {allowedZones.map((z) => (
              <option key={z.id} value={z.id}>
                {z.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => void handleRefreshWeather()}
            disabled={weatherLoading}
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-[#0b1d33] hover:bg-slate-50"
          >
            {weatherLoading ? "Refreshing weather..." : "Refresh weather"}
          </button>
        </div>
      </header>

      {/* Selected Zone Weather Strip */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-[#0b1d33]">Zone Weather</span>
            <span className="rounded bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
              Actual API Data
            </span>
          </div>
          {weather && weather.status === "ok" ? (
            <p className="text-xs text-slate-600">
              <strong>{weather.temperatureC}°C</strong> ·{" "}
              <span className="capitalize">{weather.weatherDescription}</span> · Visibility:{" "}
              <strong>{weather.visibilityMeters ?? "—"} m</strong> · Humidity:{" "}
              <strong>{weather.humidityPct}%</strong> · Wind:{" "}
              <strong>{weather.windSpeedMs} m/s</strong> · Updated:{" "}
              {weather.observedAt ? formatIstTimestamp(weather.observedAt) : "—"}
            </p>
          ) : (
            <p className="text-xs text-amber-800">
              {weather?.error || "Weather unavailable for this zone."}
            </p>
          )}
        </div>
        <Link
          href={`/dashboard/weather?zoneId=${selectedZoneId}`}
          className="text-xs font-medium text-[#2457d6] hover:underline"
        >
          Full Weather Intelligence →
        </Link>
      </section>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800"
        >
          {error}
        </div>
      )}

      {/* Three Horizontal Camera Cards */}
      <section className="grid gap-4 md:grid-cols-3">
        {zoneCameras.map((cam, idx) => {
          const roleTitle =
            idx === 0
              ? "Camera 1 — Upstream"
              : idx === 1
              ? "Camera 2 — Midstream"
              : "Camera 3 — Downstream";
          const clip = clips[cam.id];
          const jb = cameraJobs[cam.id];
          const stRow: CameraStatusRow | undefined = !clip
            ? undefined
            : jb
            ? {
                cameraId: cam.id,
                orderIndex: idx,
                jobId: jb.jobId,
                jobStatus: jb.status,
                progressPct: jb.progressPct,
                jobError: jb.error ?? null,
                results: jb.results ?? null,
              }
            : cameraStatuses.find((s) => s.cameraId === cam.id);
          const cardState = getCardStateLabel(clip, stRow);
          const mvTrend = stRow?.results?.speedMetrics?.relativeMovementTrend;
          const hasRedSignal =
            Boolean(stRow?.results?.densityAndClustering?.queueFormationDetected) ||
            mvTrend === "sudden_slowing" ||
            mvTrend === "stationary";
          const hasAmberSignal =
            !hasRedSignal && (mvTrend === "slowing" || mvTrend === "insufficient_data");
          const cardAccentBorder = hasRedSignal
            ? "border-red-300"
            : hasAmberSignal
            ? "border-amber-300"
            : "border-slate-200";

          return (
            <div
              key={cam.id}
              className={`rounded-xl border ${cardAccentBorder} bg-white p-4 flex flex-col justify-between gap-3`}
            >
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#2457d6]">{roleTitle}</span>
                  <span
                    className={`rounded border px-2 py-0.5 text-[11px] font-semibold ${stateBadgeClass(
                      cardState
                    )}`}
                  >
                    {cardState}
                    {cardState === "PROCESSING" ? ` (${stRow?.progressPct ?? 0}%)` : ""}
                  </span>
                </div>

                <div>
                  <div className="flex flex-wrap items-center gap-1.5 mb-1">
                    <span className="rounded bg-slate-100 border border-slate-200 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#0b1d33]">
                      {cam.zoneId.replace("zone-", "Zone ").toUpperCase()}
                    </span>
                    <span className="rounded bg-blue-50 border border-blue-200 px-1.5 py-0.5 text-[10px] font-mono font-semibold text-[#2457d6]">
                      {cam.id.toUpperCase()}
                    </span>
                  </div>
                  <h2 className="text-sm font-semibold text-[#0b1d33]">{cam.name}</h2>
                  <p className="text-xs text-slate-500">
                    {cam.locationLabel} · {cam.lat.toFixed(3)}, {cam.lng.toFixed(3)}
                  </p>
                </div>

                {clip ? (
                  <video
                    key={clip.url}
                    src={clip.url}
                    controls
                    muted
                    playsInline
                    className="w-full h-36 rounded-lg bg-black object-cover"
                  />
                ) : (
                  <div className="h-36 rounded-lg bg-slate-100 border border-dashed border-slate-300 flex items-center justify-center text-xs text-slate-500">
                    No video uploaded
                  </div>
                )}

                {stRow?.results ? (
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs space-y-1">
                    <span className="inline-block rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-[#2457d6]">
                      Uploaded Video Analysis
                    </span>
                    <p className="text-[#0b1d33]">
                      <strong>Detections:</strong> {stRow.results.totalFrameDetections} (~
                      {stRow.results.totalUniqueTrackedObjects ?? 0} tracked)
                    </p>
                    <p className="text-slate-600">
                      <strong>Movement:</strong>{" "}
                      <span
                        className={
                          mvTrend === "sudden_slowing" || mvTrend === "stationary"
                            ? "font-semibold text-red-700"
                            : mvTrend === "slowing" || mvTrend === "insufficient_data"
                            ? "font-semibold text-amber-700"
                            : "font-semibold text-emerald-700"
                        }
                      >
                        {mvTrend?.replace(/_/g, " ") ?? "—"}
                      </span>
                    </p>
                    <p className="text-slate-600">
                      <strong>Density:</strong>{" "}
                      {stRow.results.densityAndClustering?.meanVehiclesPerFrame} veh/frame
                    </p>
                  </div>
                ) : stRow?.jobError ? (
                  <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                    {stRow.jobError}
                  </div>
                ) : null}
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                <label className="cursor-pointer rounded-md bg-[#0b1d33] px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800">
                  {uploadingCam === cam.id ? "Uploading..." : clip ? "Replace video" : "Upload video"}
                  <input
                    type="file"
                    accept="video/mp4,video/webm,video/quicktime"
                    disabled={uploadingCam !== null}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleUploadAndProcess(cam.id, f);
                      e.target.value = "";
                    }}
                    className="hidden"
                  />
                </label>

                <div className="flex items-center gap-2">
                  {(cardState === "FAILED" || cardState === "UPLOADED") && (
                    <button
                      type="button"
                      onClick={() => void handleRetry(cam.id)}
                      className="rounded border border-blue-300 bg-blue-50 px-2.5 py-1 text-xs font-medium text-[#2457d6] hover:bg-blue-100"
                    >
                      {cardState === "FAILED" ? "Retry" : "Process"}
                    </button>
                  )}
                  <Link
                    href={`/dashboard/cameras/${cam.id}`}
                    className="text-xs font-medium text-[#2457d6] hover:underline"
                  >
                    Inspect
                  </Link>
                </div>
              </div>
            </div>
          );
        })}
      </section>

      {/* Single Consolidated Progress & Primary Action */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1.5 flex-1 min-w-[240px]">
          <div className="flex items-center justify-between text-xs font-semibold text-[#0b1d33]">
            <span>Three-Camera Corridor Readiness</span>
            <span>{completedCount} / 3 Completed</span>
          </div>
          <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
            <div
              className="h-full bg-[#2457d6] transition-all duration-300"
              style={{ width: `${(completedCount / 3) * 100}%` }}
            />
          </div>
          <p className="text-xs text-slate-500">
            {allThreeReady
              ? "All three camera clips processed and validated. Ready to run consolidated Groq analysis."
              : "Consolidated analysis unlocks only after all three camera clips finish processing."}
          </p>
        </div>

        <button
          type="button"
          disabled={!allThreeReady || runningAnalysis}
          onClick={() => void handleRunCorridorAnalysis()}
          className="rounded-md bg-[#2457d6] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#1b44ab] disabled:opacity-50"
        >
          {runningAnalysis ? "Running Corridor Analysis..." : "Run Corridor Analysis"}
        </button>
      </section>

      {/* 4-Section Recommended Report Presentation (only shown while all 3 clips remain uploaded & completed; historical reports remain in History & Risk Assessment) */}
      {allThreeReady && assessment && (
        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-6">
          {/* 1. Executive Intelligence Brief + Visual Red-Zone Corridor Strip */}
          <div className="space-y-4 border-b border-slate-200 pb-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <span className="rounded bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                  Actual API Data · Groq ({assessment.modelUsed})
                </span>
                <h2 className="mt-1.5 text-lg font-semibold text-[#0b1d33]">
                  1. Executive Intelligence Brief
                </h2>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`rounded-full border px-3 py-1 text-xs font-bold uppercase ${
                    assessment.riskSeverity === "critical" || assessment.riskSeverity === "high"
                      ? "border-red-300 bg-red-50 text-red-800"
                      : assessment.riskSeverity === "moderate"
                      ? "border-amber-300 bg-amber-50 text-amber-900"
                      : "border-emerald-300 bg-emerald-50 text-emerald-800"
                  }`}
                >
                  {assessment.riskSeverity} RISK
                </span>
                <span className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-semibold uppercase text-slate-700">
                  Confidence: {assessment.confidence}
                </span>
              </div>
            </div>

            {/* Visual Corridor Red-Zone Strip */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[#0b1d33] uppercase tracking-wide">
                  Corridor Red-Zone &amp; Telemetry Map (Upstream → Downstream)
                </span>
                <div className="flex items-center gap-3 text-[11px]">
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2.5 w-2.5 rounded-full bg-red-600" /> Red Zone / Hotspot
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2.5 w-2.5 rounded-full bg-amber-500" /> Caution
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" /> Normal
                  </span>
                </div>
              </div>
              <div className="grid gap-3 md:grid-cols-3">
                {zoneCameras.map((cam, idx) => {
                  const res = cameraJobs[cam.id]?.results;
                  const trend = res?.speedMetrics?.relativeMovementTrend ?? "insufficient_data";
                  const queue = Boolean(res?.densityAndClustering?.queueFormationDetected);
                  const density = res?.densityAndClustering?.meanVehiclesPerFrame ?? 0;
                  const dets = res?.totalFrameDetections ?? 0;
                  const criticalLocs = (
                    assessment.trafficAssessmentDetail?.criticalLocations ?? []
                  )
                    .join(" ")
                    .toLowerCase();
                  const kmStr = cam.locationLabel.split("·")[0]?.trim().toLowerCase() ?? "";
                  const isCriticalLoc =
                    criticalLocs.includes(cam.id.toLowerCase()) ||
                    (kmStr && criticalLocs.includes(kmStr));

                  const zoneLevel: "red" | "amber" | "green" =
                    queue ||
                    trend === "sudden_slowing" ||
                    trend === "stationary" ||
                    isCriticalLoc
                      ? "red"
                      : density >= 1.5 || dets === 0
                      ? "amber"
                      : "green";

                  const cardTheme =
                    zoneLevel === "red"
                      ? "border-red-300 bg-red-50/90"
                      : zoneLevel === "amber"
                      ? "border-amber-300 bg-amber-50/80"
                      : "border-emerald-300 bg-emerald-50/70";
                  const pillTheme =
                    zoneLevel === "red"
                      ? "bg-red-600 text-white"
                      : zoneLevel === "amber"
                      ? "bg-amber-500 text-white"
                      : "bg-emerald-600 text-white";
                  const roleTag =
                    idx === 0 ? "Upstream" : idx === 1 ? "Midstream" : "Downstream";

                  return (
                    <div
                      key={cam.id}
                      className={`rounded-lg border p-3.5 space-y-2 ${cardTheme}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold uppercase text-slate-600">
                          {roleTag} · {cam.id.toUpperCase()}
                        </span>
                        <span
                          className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${pillTheme}`}
                        >
                          {zoneLevel === "red"
                            ? "RED ZONE"
                            : zoneLevel === "amber"
                            ? "CAUTION"
                            : "NORMAL"}
                        </span>
                      </div>
                      <p className="text-xs font-semibold text-[#0b1d33]">{cam.name}</p>
                      <div className="grid grid-cols-3 gap-1.5 pt-1 text-[11px]">
                        <div className="rounded bg-white/80 px-2 py-1 border border-slate-200/70">
                          <span className="block text-[10px] text-slate-500">Detections</span>
                          <strong className="text-[#0b1d33]">{dets}</strong>
                        </div>
                        <div className="rounded bg-white/80 px-2 py-1 border border-slate-200/70">
                          <span className="block text-[10px] text-slate-500">Density</span>
                          <strong className="text-[#0b1d33]">{density}/fr</strong>
                        </div>
                        <div className="rounded bg-white/80 px-2 py-1 border border-slate-200/70">
                          <span className="block text-[10px] text-slate-500">Queue</span>
                          <strong className="text-[#0b1d33]">{queue ? "Yes" : "No"}</strong>
                        </div>
                      </div>
                      <p className="text-[11px] text-slate-700">
                        <strong>Movement:</strong> {trend.replace(/_/g, " ")}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>

            <p className="text-sm leading-relaxed text-[#0b1d33]">
              {assessment.executiveAssessment}
            </p>
            {assessment.monitoringPriority && (
              <p className="text-xs text-slate-600">
                <strong>Monitoring Priority:</strong> {assessment.monitoringPriority}
              </p>
            )}
          </div>

          {/* 2. Key Intelligence Findings */}
          <div className="space-y-4 border-b border-slate-200 pb-5">
            <h3 className="text-base font-semibold text-[#0b1d33]">
              2. Key Intelligence Findings
            </h3>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 space-y-1">
                <p className="text-xs text-slate-500">Weather risk</p>
                <p className="text-lg font-bold uppercase text-[#0b1d33]">
                  {assessment.weatherAssessmentDetail?.weatherRisk ?? "LOW"}
                </p>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {assessment.weatherRiskAssessment}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 space-y-1">
                <p className="text-xs text-slate-500">
                  Traffic risk &amp; trend ({assessment.trafficAssessmentDetail?.trend ?? "UNCERTAIN"})
                </p>
                <p className="text-lg font-bold uppercase text-[#0b1d33]">
                  {assessment.riskSeverity}
                </p>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {assessment.trafficBehaviourAnalysis}
                </p>
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 p-4 space-y-1.5 text-xs">
              <p className="font-semibold text-[#0b1d33]">Cross-Camera Analysis</p>
              <p className="text-slate-600 leading-relaxed">
                {assessment.crossCameraAnalysis || assessment.crossCameraCorrelation}
              </p>
            </div>

            {assessment.keyObservations && assessment.keyObservations.length > 0 && (
              <div className="grid gap-3 md:grid-cols-2 text-xs">
                {assessment.keyObservations.map((obs, idx) => (
                  <div
                    key={idx}
                    className="rounded-lg border border-slate-200 bg-slate-50/50 p-3.5 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#0b1d33]">{obs.title}</span>
                      <span className="rounded bg-white border border-slate-200 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-700">
                        {obs.severity}
                      </span>
                    </div>
                    <p className="text-slate-600">{obs.finding}</p>
                    <p className="text-slate-500">
                      <strong>Significance:</strong> {obs.operationalSignificance} ·{" "}
                      <strong>Location:</strong> {obs.location}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 3. Operator-Managed Actions */}
          <div className="space-y-3 border-b border-slate-200 pb-5">
            <h3 className="text-base font-semibold text-[#0b1d33]">
              3. Operator-Managed Actions
            </h3>
            {renderRecs([
              ...assessment.recommendedImmediateMeasures,
              ...assessment.suggestedAuthorityActions,
              ...assessment.recommendedPreventiveMeasures,
            ])}
          </div>

          {/* 4. Evidence & Data Reliability */}
          <details className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
            <summary className="cursor-pointer font-semibold text-[#0b1d33]">
              4. Evidence &amp; Data Reliability (Camera Detections, Quality Notes &amp; Limitations)
            </summary>
            <div className="mt-3 space-y-2">
              {assessment.dataQualityNotes && assessment.dataQualityNotes.length > 0 && (
                <div>
                  <p className="font-semibold text-[#0b1d33]">Data Quality &amp; Limitations:</p>
                  <ul className="list-disc pl-4 mt-1 space-y-1">
                    {assessment.dataQualityNotes.map((n, i) => (
                      <li key={i}>{n}</li>
                    ))}
                  </ul>
                </div>
              )}
              <p>
                <strong>Generated:</strong> {formatIstTimestamp(assessment.generatedAt)} ·{" "}
                <strong>Model:</strong> {assessment.modelUsed}
              </p>
            </div>
          </details>
        </section>
      )}
    </div>
  );
}
