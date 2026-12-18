import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import AccessDenied from "@/components/ahead/AccessDenied";
import AppShell from "@/components/ahead/AppShell";
import { DEMO_CAMERAS, DEMO_SEGMENTS, DEMO_ZONES } from "@/data/ahead-seed";
import { getDefaultRouteForRole, getServerSession } from "@/lib/ahead/auth";
import {
  formatIstTimestamp,
  getFreshnessBadgeClasses,
  getFreshnessFromStatus,
} from "@/lib/ahead/format";
import { canAccessCamera, getScopedDataForSession } from "@/lib/ahead/scope";
import { getLatestJobForCamera, readClipMetadata } from "@/lib/ahead/video-storage";

async function CameraDetailContent({
  params,
}: {
  params: Promise<{ cameraId: string }>;
}) {
  const { cameraId } = await params;
  const session = await getServerSession();
  if (!session) redirect("/login");

  const camera = DEMO_CAMERAS.find((c) => c.id === cameraId);
  if (!camera) notFound();

  if (!canAccessCamera(session, cameraId)) {
    return (
      <AccessDenied
        title="Camera Access Restricted"
        message={`Your account (${session.role.replace("_", " ")}) is not authorized to inspect ${camera.name}.`}
        authorizedHref={getDefaultRouteForRole(session.role, session.scope.zoneIds)}
        authorizedLabel="Return to your authorized workspace"
      />
    );
  }

  const { zones } = getScopedDataForSession(session);
  const zone = DEMO_ZONES.find((z) => z.id === camera.zoneId);
  const segment = DEMO_SEGMENTS.find((s) => s.id === camera.segmentId);
  const freshness = getFreshnessFromStatus(camera.connectionStatus);

  const [clip, latestJob] = await Promise.all([
    readClipMetadata(camera.id),
    getLatestJobForCamera(camera.id),
  ]);

  return (
    <AppShell
      session={session}
      zones={zones}
      activePath={`/dashboard/zones/${camera.zoneId}`}
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
          <Link
            href={`/dashboard/zones/${camera.zoneId}`}
            className="font-medium text-[#2457d6] hover:underline"
          >
            ← Back to {zone?.name ?? camera.zoneId}
          </Link>
          <Link
            href={`/dashboard/corridor?zoneId=${camera.zoneId}`}
            className="rounded-md bg-[#2457d6] px-3 py-1.5 font-medium text-white hover:bg-[#1b44ab]"
          >
            Upload or Analyse in Corridor Monitoring →
          </Link>
        </div>

        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-[#0b1d33]">
              {camera.name}
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              {camera.locationLabel} · {segment?.name ?? camera.segmentId}
            </p>
          </div>
          <span
            className={`rounded border px-2.5 py-1 text-xs font-semibold ${getFreshnessBadgeClasses(
              freshness
            )}`}
          >
            {freshness} (Demo Topology)
          </span>
        </header>

        {/* Footage Playback (Read-only inspection) */}
        <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="border-b border-slate-200 px-5 py-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#0b1d33]">Uploaded Footage</h2>
            {clip && (
              <span className="rounded bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-[#2457d6]">
                Uploaded Video Analysis
              </span>
            )}
          </div>
          <div className="bg-[#061120] text-white">
            {clip ? (
              <video
                src={clip.url}
                controls
                muted
                playsInline
                className="w-full max-h-[360px] bg-black"
              />
            ) : (
              <div className="p-8 text-center text-xs text-slate-300">
                No footage uploaded yet. Use{" "}
                <Link
                  href={`/dashboard/corridor?zoneId=${camera.zoneId}`}
                  className="text-[#6ea0ff] underline"
                >
                  Corridor Monitoring
                </Link>{" "}
                to upload and process clips.
              </div>
            )}
          </div>
        </section>

        {/* Latest CV Detection Results */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-[#0b1d33]">
              Latest YOLO / OpenCV Detections
            </h2>
            {latestJob && (
              <span className="text-xs text-slate-500">
                Job {latestJob.jobId} · {latestJob.status}
              </span>
            )}
          </div>

          {!latestJob?.results ? (
            <p className="text-xs text-slate-500">
              No completed video analysis results for this camera yet.
            </p>
          ) : (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-4 text-xs">
                <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
                  <p className="text-slate-500">Total Detections</p>
                  <p className="mt-1 font-semibold text-[#0b1d33]">
                    {latestJob.results.totalFrameDetections} (~
                    {latestJob.results.totalUniqueTrackedObjects ?? 0} tracked)
                  </p>
                </div>
                <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
                  <p className="text-slate-500">Movement Trend</p>
                  <p className="mt-1 font-semibold text-[#0b1d33] capitalize">
                    {latestJob.results.speedMetrics?.relativeMovementTrend.replace("_", " ")}
                  </p>
                </div>
                <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
                  <p className="text-slate-500">Mean Density</p>
                  <p className="mt-1 font-semibold text-[#0b1d33]">
                    {latestJob.results.densityAndClustering?.meanVehiclesPerFrame} veh/frame
                  </p>
                </div>
                <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
                  <p className="text-slate-500">Processed At</p>
                  <p className="mt-1 font-semibold text-[#0b1d33]">
                    {latestJob.finishedAt ? formatIstTimestamp(latestJob.finishedAt) : "—"}
                  </p>
                </div>
              </div>

              {latestJob.results.evidenceFrames.length > 0 && (
                <div className="grid gap-3 sm:grid-cols-3">
                  {latestJob.results.evidenceFrames.map((ev) => (
                    <figure
                      key={ev.filename}
                      className="rounded-lg border border-slate-200 overflow-hidden bg-slate-50"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={`/api/ahead/cameras/${camera.id}/evidence/${latestJob.jobId}/${ev.filename}`}
                        alt={`Evidence at ${ev.timestampLabel}`}
                        className="w-full h-36 object-cover bg-slate-900"
                      />
                      <figcaption className="p-2 text-xs flex justify-between text-slate-700">
                        <span>{ev.timestampLabel}</span>
                        <span>{ev.detectionCount} detections</span>
                      </figcaption>
                    </figure>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}

export default function CameraDetailPage({
  params,
}: {
  params: Promise<{ cameraId: string }>;
}) {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-slate-500">Loading camera...</div>}>
      <CameraDetailContent params={params} />
    </Suspense>
  );
}
