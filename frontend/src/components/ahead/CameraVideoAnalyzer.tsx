"use client";

import { useEffect, useState } from "react";
import { formatIstTimestamp } from "@/lib/ahead/format";
import type {
  DevClipMetadata,
  OperatorReviewStatus,
  VideoAnalysisJob,
} from "@/lib/ahead/types";

interface CameraVideoAnalyzerProps {
  cameraId: string;
  cameraName: string;
  sourceType: string;
  reliabilityNote: string;
}

function formatReviewBadge(status?: OperatorReviewStatus) {
  switch (status) {
    case "confirmed_by_operator":
      return {
        label: "Confirmed by operator",
        classes: "bg-emerald-50 text-emerald-800 border-emerald-200",
      };
    case "flagged_for_followup":
      return {
        label: "Flagged for follow-up",
        classes: "bg-amber-50 text-amber-800 border-amber-200",
      };
    case "dismissed_by_operator":
      return {
        label: "Dismissed by operator",
        classes: "bg-slate-100 text-slate-700 border-slate-300",
      };
    default:
      return {
        label: "Needs operator review",
        classes: "bg-blue-50 text-[#2457d6] border-blue-200",
      };
  }
}

export default function CameraVideoAnalyzer({
  cameraId,
  cameraName,
  sourceType,
  reliabilityNote,
}: CameraVideoAnalyzerProps) {
  const [clip, setClip] = useState<DevClipMetadata | null>(null);
  const [job, setJob] = useState<VideoAnalysisJob | null>(null);
  const [uploading, setUploading] = useState(false);
  const [startingAnalysis, setStartingAnalysis] = useState(false);
  const [reviewSaving, setReviewSaving] = useState(false);
  const [operatorNote, setOperatorNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch(`/api/ahead/cameras/${cameraId}/clip`).then((r) =>
        r.ok ? r.json() : { clip: null }
      ),
      fetch(`/api/ahead/cameras/${cameraId}/analyze`).then((r) =>
        r.ok ? r.json() : { job: null }
      ),
    ])
      .then(([clipData, jobData]: [
        { clip?: DevClipMetadata | null },
        { job?: VideoAnalysisJob | null },
      ]) => {
        if (!active) return;
        setClip(clipData.clip ?? null);
        setJob(jobData.job ?? null);
        if (jobData.job?.operatorNote) {
          setOperatorNote(jobData.job.operatorNote);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [cameraId]);

  // Poll active jobs so operators can leave and return without losing progress
  useEffect(() => {
    if (!job || (job.status !== "queued" && job.status !== "processing")) {
      return;
    }
    const timer = setInterval(async () => {
      try {
        const res = await fetch(
          `/api/ahead/cameras/${cameraId}/analyze?jobId=${encodeURIComponent(job.jobId)}`
        );
        if (!res.ok) return;
        const data = (await res.json()) as { job?: VideoAnalysisJob | null };
        if (data.job) {
          setJob(data.job);
        }
      } catch {
        // Keep polling on transient network error
      }
    }, 1500);
    return () => clearInterval(timer);
  }, [cameraId, job]);

  async function handleUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("clip", file);
      const res = await fetch(`/api/ahead/cameras/${cameraId}/clip`, {
        method: "POST",
        body: formData,
      });
      const data = (await res.json()) as { clip?: DevClipMetadata; error?: string };
      if (!res.ok) {
        setError(data.error ?? "Video upload failed.");
        return;
      }
      if (data.clip) {
        setClip(data.clip);
      }
    } catch {
      setError("Network error while uploading video.");
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  }

  async function handleRemoveClip() {
    setError(null);
    await fetch(`/api/ahead/cameras/${cameraId}/clip`, { method: "DELETE" });
    setClip(null);
  }

  async function handleStartAnalysis() {
    setError(null);
    setStartingAnalysis(true);
    try {
      const res = await fetch(`/api/ahead/cameras/${cameraId}/analyze`, {
        method: "POST",
      });
      const data = (await res.json()) as { job?: VideoAnalysisJob; error?: string };
      if (!res.ok) {
        setError(data.error ?? "Could not start video analysis.");
        return;
      }
      if (data.job) {
        setJob(data.job);
      }
    } catch {
      setError("Network error while starting video analysis.");
    } finally {
      setStartingAnalysis(false);
    }
  }

  async function handleReview(reviewStatus: OperatorReviewStatus) {
    if (!job) return;
    setReviewSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/ahead/cameras/${cameraId}/analyze`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jobId: job.jobId,
          reviewStatus,
          operatorNote,
        }),
      });
      const data = (await res.json()) as { job?: VideoAnalysisJob; error?: string };
      if (!res.ok) {
        setError(data.error ?? "Could not save review decision.");
        return;
      }
      if (data.job) {
        setJob(data.job);
      }
    } catch {
      setError("Network error while saving review decision.");
    } finally {
      setReviewSaving(false);
    }
  }

  const isRunning = job?.status === "queued" || job?.status === "processing";
  const hasCompleted =
    job?.status === "completed" || job?.status === "completed_with_warnings";
  const reviewBadge = formatReviewBadge(job?.reviewStatus);

  const analysisStatusLabel = isRunning
    ? `Analysis in progress (${job?.progressPct ?? 0}%)`
    : job?.status === "failed"
    ? "Analysis failed"
    : hasCompleted
    ? job?.status === "completed_with_warnings"
      ? "Analysis complete (with warnings)"
      : "Analysis complete"
    : clip
    ? "Video ready for analysis"
    : "No video uploaded";

  return (
    <div className="space-y-6">
      {/* 3. Video Panel */}
      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="border-b border-slate-200 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[#0b1d33]">Camera Video Panel</h2>
            <p className="text-xs text-slate-500">{analysisStatusLabel}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="cursor-pointer inline-flex items-center justify-center rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-[#0b1d33] transition hover:bg-slate-50">
              {uploading ? "Uploading..." : clip ? "Replace video" : "Upload video"}
              <input
                type="file"
                accept="video/mp4,video/webm,video/quicktime"
                onChange={handleUpload}
                disabled={uploading || isRunning}
                className="hidden"
              />
            </label>
            {clip && (
              <button
                type="button"
                onClick={handleRemoveClip}
                disabled={isRunning}
                className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Remove
              </button>
            )}
            {/* 4. Primary Action */}
            <button
              type="button"
              onClick={handleStartAnalysis}
              disabled={!clip || isRunning || startingAnalysis}
              className="inline-flex items-center justify-center rounded-md bg-[#2457d6] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#1b44ab] disabled:opacity-50"
            >
              {isRunning
                ? `Analysing (${job?.progressPct ?? 0}%)...`
                : hasCompleted || job?.status === "failed"
                ? "Analyse again"
                : "Analyse video"}
            </button>
          </div>
        </div>

        <div className="bg-[#061120] text-white">
          {clip ? (
            <div>
              <video
                key={clip.url}
                src={clip.url}
                controls
                muted
                playsInline
                className="w-full max-h-[380px] bg-black"
              />
              <div className="px-5 py-2.5 bg-[#0b1d33] flex flex-wrap items-center justify-between gap-2 text-xs text-slate-200">
                <span>
                  <strong>Uploaded clip:</strong> {clip.fileName} (
                  {(clip.sizeBytes / (1024 * 1024)).toFixed(2)} MB)
                </span>
                <span>Uploaded: {formatIstTimestamp(clip.uploadedAt)}</span>
              </div>
            </div>
          ) : (
            <div className="p-10 text-center space-y-2">
              <p className="text-sm font-medium text-white">
                No camera clip uploaded for {cameraName}
              </p>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                Source status: {sourceType.replace("_", " ")}. {reliabilityNote} Upload an MP4, MOV, or WebM clip (up to 50 MB) to run real frame-by-frame analysis.
              </p>
            </div>
          )}
        </div>

        {isRunning && (
          <div className="px-5 py-3 bg-blue-50 border-t border-blue-200">
            <div className="flex items-center justify-between text-xs font-medium text-[#0b1d33] mb-1.5">
              <span>Analysis in progress — decoding frames and detecting road users</span>
              <span>{job?.progressPct ?? 0}%</span>
            </div>
            <div className="h-2 w-full rounded-full bg-blue-100 overflow-hidden">
              <div
                className="h-full bg-[#2457d6] transition-all duration-300"
                style={{ width: `${job?.progressPct ?? 5}%` }}
              />
            </div>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="px-5 py-3 bg-red-50 border-t border-red-200 text-xs text-red-700"
          >
            {error}
          </div>
        )}
      </section>

      {/* 5. Analysis Results */}
      {job?.status === "failed" && (
        <section className="rounded-xl border border-red-200 bg-red-50 p-5 space-y-2">
          <h2 className="text-base font-semibold text-red-900">
            Video Analysis Could Not Complete
          </h2>
          <p className="text-sm text-red-800">
            {job.error || "The uploaded clip could not be processed."}
          </p>
          <p className="text-xs text-red-700">
            No findings were generated. Please upload a valid, readable MP4, MOV, or WebM clip and try again.
          </p>
        </section>
      )}

      {hasCompleted && job?.results && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700">
                Real Video Analysis Results · {job.clipFileName}
              </span>
              <h2 className="mt-1 text-lg font-semibold text-[#0b1d33]">
                {job.results.totalFrameDetections === 0 &&
                job.results.qualityWarnings.length > 0
                  ? "Video quality is too poor to assess reliably"
                  : job.results.totalFrameDetections === 0
                  ? "No reliable finding — no supported road users detected"
                  : `${job.results.totalFrameDetections} frame detections across ${job.analysisParameters?.sampledFrameCount ?? 0} sampled frames`}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Completed {job.finishedAt ? formatIstTimestamp(job.finishedAt) : ""} ·{" "}
                {job.results.visibilityAssessment}
              </p>
            </div>
            <span
              className={`rounded border px-2.5 py-1 text-xs font-semibold ${reviewBadge.classes}`}
            >
              {reviewBadge.label}
            </span>
          </div>

          {job.results.qualityWarnings.length > 0 && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 space-y-1.5">
              <p className="text-xs font-semibold text-amber-900">
                Video Quality &amp; Reliability Warnings
              </p>
              <ul className="list-disc pl-4 space-y-1 text-xs text-amber-800">
                {job.results.qualityWarnings.map((w, idx) => (
                  <li key={idx}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Detection Summary */}
          <div className="grid gap-4 md:grid-cols-3">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
              <p className="text-xs font-medium text-slate-500">
                Detections by Road-User Class
              </p>
              {Object.keys(job.results.detectionsByClass).length === 0 ? (
                <p className="mt-2 text-sm font-medium text-slate-600">
                  No supported classes detected
                </p>
              ) : (
                <ul className="mt-2 space-y-1 text-sm">
                  {Object.entries(job.results.detectionsByClass).map(([cls, count]) => (
                    <li key={cls} className="flex items-center justify-between">
                      <span className="capitalize text-[#0b1d33]">{cls}</span>
                      <span className="font-semibold text-[#0b1d33]">{count}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
              <p className="text-xs font-medium text-slate-500">
                Approximate Tracked Objects
              </p>
              {Object.keys(job.results.approximateUniqueTracksByClass).length === 0 ? (
                <p className="mt-2 text-sm font-medium text-slate-600">None tracked</p>
              ) : (
                <ul className="mt-2 space-y-1 text-sm">
                  {Object.entries(job.results.approximateUniqueTracksByClass).map(
                    ([cls, count]) => (
                      <li key={cls} className="flex items-center justify-between">
                        <span className="capitalize text-[#0b1d33]">{cls}</span>
                        <span className="font-semibold text-[#0b1d33]">~{count}</span>
                      </li>
                    )
                  )}
                </ul>
              )}
              <p className="mt-2 text-[11px] text-slate-500">
                Linked across sampled frames (approximate).
              </p>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
              <p className="text-xs font-medium text-slate-500">
                Time Ranges with Activity
              </p>
              {job.results.detectionTimeRanges.length === 0 ? (
                <p className="mt-2 text-sm font-medium text-slate-600">None</p>
              ) : (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {job.results.detectionTimeRanges.map((range) => (
                    <span
                      key={range}
                      className="rounded bg-white border border-slate-200 px-2 py-0.5 text-xs font-mono text-[#0b1d33]"
                    >
                      {range}
                    </span>
                  ))}
                </div>
              )}
              <p className="mt-2 text-[11px] text-slate-500">
                Clip duration: {job.videoMetadata?.durationSec ?? 0}s
              </p>
            </div>
          </div>

          {/* Annotated Evidence Frames */}
          {job.results.evidenceFrames.length > 0 && (
            <div className="space-y-2.5">
              <h3 className="text-sm font-semibold text-[#0b1d33]">
                Annotated Evidence Frames
              </h3>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {job.results.evidenceFrames.map((ev) => (
                  <figure
                    key={ev.filename}
                    className="rounded-lg border border-slate-200 overflow-hidden bg-slate-50"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={`/api/ahead/cameras/${cameraId}/evidence/${job.jobId}/${ev.filename}`}
                      alt={`Evidence frame at ${ev.timestampLabel}`}
                      className="w-full h-40 object-cover bg-slate-900"
                    />
                    <figcaption className="p-2.5 text-xs space-y-1">
                      <div className="flex items-center justify-between font-medium text-[#0b1d33]">
                        <span>At {ev.timestampLabel}</span>
                        <span>{ev.detectionCount} detections</span>
                      </div>
                      {ev.qualityFlags.length > 0 && (
                        <p className="text-[11px] text-amber-700">
                          Quality flags: {ev.qualityFlags.join(", ")}
                        </p>
                      )}
                    </figcaption>
                  </figure>
                ))}
              </div>
            </div>
          )}

          {/* Model Limitations & Advisory Notice */}
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600 space-y-1.5">
            <p className="font-semibold text-[#0b1d33]">
              Important Advisory &amp; Model Limitations
            </p>
            <p>
              Automated detections are advisory only and require operator verification. This model does <strong>not</strong> detect:{" "}
              {job.results.doesNotDetect.join("; ")}.
            </p>
          </div>

          {/* Operator Review */}
          <div className="border-t border-slate-200 pt-4 space-y-3">
            <h3 className="text-sm font-semibold text-[#0b1d33]">
              Operator Review Decision
            </h3>
            <textarea
              rows={2}
              value={operatorNote}
              onChange={(e) => setOperatorNote(e.target.value)}
              placeholder="Add operator verification notes (optional)..."
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-[#0b1d33] focus:border-[#2457d6] focus:outline-none"
            />
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={reviewSaving}
                onClick={() => handleReview("confirmed_by_operator")}
                className="rounded-md bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
              >
                Confirm findings
              </button>
              <button
                type="button"
                disabled={reviewSaving}
                onClick={() => handleReview("flagged_for_followup")}
                className="rounded-md bg-amber-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-700 disabled:opacity-50"
              >
                Flag for follow-up
              </button>
              <button
                type="button"
                disabled={reviewSaving}
                onClick={() => handleReview("dismissed_by_operator")}
                className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Dismiss
              </button>
              {job.reviewedBy && job.reviewedAt && (
                <span className="text-xs text-slate-500 ml-auto">
                  Reviewed by {job.reviewedBy} at {formatIstTimestamp(job.reviewedAt)}
                </span>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Collapsible Technical Details */}
      {job && (
        <details className="rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-600">
          <summary className="cursor-pointer font-semibold text-[#0b1d33]">
            Technical details (audit &amp; model metadata)
          </summary>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <p>
              <strong>Job ID:</strong> {job.jobId}
            </p>
            <p>
              <strong>Status:</strong> {job.status}
            </p>
            {job.analysisParameters && (
              <>
                <p>
                  <strong>Model:</strong> {job.analysisParameters.modelName} (
                  {job.analysisParameters.modelFramework})
                </p>
                <p>
                  <strong>Sampling:</strong> Every {job.analysisParameters.sampleIntervalSec}s (
                  {job.analysisParameters.sampledFrameCount} sampled /{" "}
                  {job.analysisParameters.usableFrameCount} clear)
                </p>
                <p>
                  <strong>Tracking:</strong> {job.analysisParameters.trackingMethod}
                </p>
              </>
            )}
            {job.videoMetadata && (
              <p>
                <strong>Video:</strong> {job.videoMetadata.width}x{job.videoMetadata.height} @{" "}
                {job.videoMetadata.fps} fps ({job.videoMetadata.container})
              </p>
            )}
            {job.processingDurationMs !== undefined && (
              <p>
                <strong>Processing time:</strong> {(job.processingDurationMs / 1000).toFixed(2)}s
              </p>
            )}
            {job.technicalError && (
              <p className="sm:col-span-2 text-red-700">
                <strong>Error log:</strong> {job.technicalError}
              </p>
            )}
          </div>
        </details>
      )}
    </div>
  );
}
