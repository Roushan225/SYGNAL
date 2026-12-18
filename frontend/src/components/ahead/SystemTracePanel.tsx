"use client";

import type { SystemTraceEvent } from "@/lib/ahead/types";

interface SystemTracePanelProps {
  trace: SystemTraceEvent[];
  simulationRunId: string | null;
  darkTheme?: boolean;
  editorialTheme?: boolean;
}

const CAPABILITY_CARDS = [
  {
    title: "Direction-Aware Matching",
    body: "Matches observations strictly against directed road_segments so Northbound events do not alert Southbound drivers.",
  },
  {
    title: "Honest Uncertainty",
    body: "Fog scores are uncalibrated visual indicators (not metres); uncalibrated motion is never presented as km/h.",
  },
  {
    title: "Human Approval Gate",
    body: "Real-world warnings always require operator approval. Only verified simulation runs may auto-dispatch.",
  },
  {
    title: "Shared Backend Trace",
    body: "Every step shown here is recorded by the backend under one simulationRunId — never animated locally.",
  },
];

function badgeForStatus(status: SystemTraceEvent["status"], editorial: boolean): string {
  if (editorial) {
    switch (status) {
      case "completed":
        return "bg-[#15120f] text-white border-[#15120f]";
      case "running":
        return "bg-[#e10600] text-white border-[#e10600]";
      case "pending":
        return "bg-[#fff2f2] text-[#a30500] border-[#e10600]/40";
      case "skipped":
        return "bg-[#f3efe8] text-[#6b645c] border-[#15120f]/15";
      case "failed":
        return "bg-[#e10600]/15 text-[#a30500] border-[#e10600]";
      default:
        return "bg-[#f3efe8] text-[#15120f] border-[#15120f]/20";
    }
  }
  switch (status) {
    case "completed":
      return "bg-emerald-500/15 text-emerald-700 border-emerald-500/30";
    case "running":
      return "bg-blue-500/15 text-blue-700 border-blue-500/30";
    case "pending":
      return "bg-amber-500/15 text-amber-700 border-amber-500/30";
    case "skipped":
      return "bg-slate-500/15 text-slate-600 border-slate-400/30";
    case "failed":
      return "bg-red-500/15 text-red-700 border-red-500/30";
    default:
      return "bg-slate-200 text-slate-700 border-slate-300";
  }
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString("en-IN", {
    timeZone: "Asia/Kolkata",
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export default function SystemTracePanel({
  trace,
  simulationRunId,
  darkTheme = false,
  editorialTheme = false,
}: SystemTracePanelProps) {
  const isEd = editorialTheme;
  const cardCls = isEd
    ? "border-[#15120f]/15 bg-white text-[#15120f] shadow-[0_12px_36px_rgba(21,18,15,0.05)]"
    : darkTheme
    ? "border-slate-800 bg-[#0b1d33] text-slate-100"
    : "border-slate-200 bg-white text-[#0b1d33]";
  const mutedCls = isEd ? "text-[#6b645c]" : darkTheme ? "text-slate-400" : "text-slate-500";

  return (
    <section
      aria-label="How AHEAD Works — Live System Trace"
      className={`rounded-2xl border p-5 space-y-4 ${cardCls}`}
    >
      <div
        className={`flex flex-wrap items-center justify-between gap-2 border-b pb-3 ${
          isEd ? "border-[#15120f]/10" : "border-slate-200/20"
        }`}
      >
        <div>
          <p
            className={`text-[10px] font-bold uppercase tracking-widest ${
              isEd ? "text-[#e10600]" : "text-[#2457d6]"
            }`}
          >
            Live System Trace
          </p>
          <h2 className="text-lg font-bold tracking-tight">How AHEAD Works</h2>
        </div>
        <div className="flex items-center gap-2 text-xs">
          {simulationRunId ? (
            <span
              className={`rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold ${
                isEd
                  ? "border-[#15120f] bg-[#15120f] text-white"
                  : "border-blue-500/30 bg-blue-500/10 text-[#2457d6]"
              }`}
            >
              {simulationRunId}
            </span>
          ) : (
            <span className={`text-[11px] ${mutedCls}`}>No active run yet</span>
          )}
          <span className={`text-[11px] ${mutedCls}`}>{trace.length} events</span>
        </div>
      </div>

      {trace.length === 0 ? (
        <div
          className={`rounded-xl border border-dashed p-5 text-center text-xs ${
            isEd
              ? "border-[#15120f]/20 bg-[#f7f5f1] text-[#6b645c]"
              : darkTheme
              ? "border-slate-700 text-slate-400"
              : "border-slate-300 text-slate-500"
          }`}
        >
          Click <strong>Run Live Demo</strong> to watch every backend processing stage appear here
          in real time with timestamps, segment IDs, correlation details, and rejection reasons.
        </div>
      ) : (
        <ol className="max-h-[420px] overflow-y-auto pr-1 space-y-2.5">
          {trace.map((item, idx) => (
            <li
              key={item.id}
              className={`rounded-xl border p-3 text-xs space-y-1.5 ${
                isEd
                  ? "border-[#15120f]/10 bg-[#f7f5f1]"
                  : darkTheme
                  ? "border-slate-800 bg-[#071324]"
                  : "border-slate-200 bg-slate-50/70"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold ${
                      isEd
                        ? "bg-[#15120f] text-white"
                        : darkTheme
                        ? "bg-slate-800 text-slate-200"
                        : "bg-slate-200 text-slate-700"
                    }`}
                  >
                    {idx + 1}
                  </span>
                  <span className="font-semibold">{item.title}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${badgeForStatus(
                      item.status,
                      isEd
                    )}`}
                  >
                    {item.status}
                  </span>
                  <span className={`font-mono text-[10px] ${mutedCls}`}>
                    {formatTime(item.occurredAt)}
                  </span>
                </div>
              </div>

              <p className={isEd ? "text-[#3a342e]" : darkTheme ? "text-slate-300" : "text-slate-700"}>
                {item.explanation}
              </p>

              <div className={`flex flex-wrap items-center gap-2 text-[10px] font-mono ${mutedCls}`}>
                <span
                  className={`rounded px-1.5 py-0.5 font-sans font-bold uppercase ${
                    isEd ? "bg-[#e10600]/10 text-[#a30500]" : "bg-amber-500/15 text-amber-600"
                  }`}
                >
                  {item.sourceType}
                </span>
                {item.cameraId && <span>cam: {item.cameraId}</span>}
                {item.segmentId && <span>seg: {item.segmentId}</span>}
                {item.hazardId && <span>haz: {item.hazardId}</span>}
                {item.warningId && <span>warn: {item.warningId}</span>}
                {item.evidenceRef && <span>ev: {item.evidenceRef}</span>}
              </div>

              {item.reason && (
                <p className={`text-[11px] font-semibold ${isEd ? "text-[#e10600]" : "text-amber-600"}`}>
                  Reason: {item.reason}
                </p>
              )}
            </li>
          ))}
        </ol>
      )}

      <div
        className={`grid gap-2.5 sm:grid-cols-2 pt-3 border-t ${
          isEd ? "border-[#15120f]/10" : "border-slate-200/20"
        }`}
      >
        {CAPABILITY_CARDS.map((card) => (
          <div
            key={card.title}
            className={`rounded-xl border p-3 text-xs ${
              isEd
                ? "border-[#15120f]/10 bg-[#f7f5f1]"
                : darkTheme
                ? "border-slate-800 bg-[#071324]"
                : "border-slate-200 bg-slate-50"
            }`}
          >
            <p className="font-bold">{card.title}</p>
            <p className={`mt-1 leading-relaxed text-[11px] ${mutedCls}`}>{card.body}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
