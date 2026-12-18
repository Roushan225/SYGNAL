import fs from "node:fs/promises";
import path from "node:path";
import { DEMO_CAMERAS, DEMO_SEGMENTS } from "@/data/ahead-seed";
import type {
  CorridorCameraInput,
  CorridorSession,
  VideoAnalysisJob,
} from "@/lib/ahead/types";
import { getLatestJobForCamera, readJob, safeId, STORAGE_ROOT } from "@/lib/ahead/video-storage";

const CORRIDORS_DIR = path.join(STORAGE_ROOT, "corridors");

export async function readCorridorSession(
  sessionId: string
): Promise<CorridorSession | null> {
  const id = safeId(sessionId);
  try {
    const raw = await fs.readFile(path.join(CORRIDORS_DIR, `${id}.json`), "utf8");
    return JSON.parse(raw) as CorridorSession;
  } catch {
    return null;
  }
}

export async function writeCorridorSession(
  session: CorridorSession
): Promise<void> {
  const id = safeId(session.sessionId);
  await fs.mkdir(CORRIDORS_DIR, { recursive: true });
  const target = path.join(CORRIDORS_DIR, `${id}.json`);
  const tmp = `${target}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(session, null, 2), "utf8");
  await fs.rename(tmp, target);
}

export async function listCorridorSessions(): Promise<CorridorSession[]> {
  try {
    const files = await fs.readdir(CORRIDORS_DIR);
    const out: CorridorSession[] = [];
    for (const f of files) {
      if (!f.endsWith(".json")) continue;
      const raw = await fs.readFile(path.join(CORRIDORS_DIR, f), "utf8");
      out.push(JSON.parse(raw) as CorridorSession);
    }
    out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return out;
  } catch {
    return [];
  }
}

export function validateThreeCameraOrder(
  cameras: CorridorCameraInput[]
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (cameras.length < 3) {
    errors.push("At least 3 consecutive cameras are required for corridor correlation.");
    return { valid: false, errors };
  }

  const uniqueIds = new Set(cameras.map((c) => c.cameraId));
  if (uniqueIds.size !== cameras.length) {
    errors.push("Each corridor camera slot must reference a distinct camera.");
  }

  const directions = new Set<string>();
  const highways = new Set<string>();

  for (const slot of cameras) {
    const cam = DEMO_CAMERAS.find((c) => c.id === slot.cameraId);
    const seg = DEMO_SEGMENTS.find((s) => s.id === slot.segmentId);
    if (!cam) {
      errors.push(`Unknown camera: ${slot.cameraId}`);
      continue;
    }
    if (!seg) {
      errors.push(`Unknown road segment for camera ${cam.name}`);
      continue;
    }
    directions.add(seg.direction);
    highways.add(cam.highwayId);
  }

  if (highways.size > 1) {
    errors.push("All corridor cameras must belong to the same highway.");
  }
  if (directions.size > 1) {
    errors.push("All corridor cameras must cover the same carriageway direction.");
  }

  return { valid: errors.length === 0, errors };
}

export async function collectAndValidateCorridorJobs(
  session: CorridorSession
): Promise<{
  orderedJobs: Array<{ slot: CorridorCameraInput; job: VideoAnalysisJob | null }>;
  allValidated: boolean;
  validationErrors: string[];
  comparisons: string[];
}> {
  const ordered = [...session.cameras].sort((a, b) => a.orderIndex - b.orderIndex);
  const validationErrors: string[] = [];
  const orderedJobs: Array<{ slot: CorridorCameraInput; job: VideoAnalysisJob | null }> = [];

  for (const slot of ordered) {
    // Always resolve the latest job for this camera so replaced clips invalidate old jobs
    const job =
      (await getLatestJobForCamera(slot.cameraId)) ??
      (slot.jobId ? await readJob(slot.jobId) : null);
    orderedJobs.push({ slot, job });

    const camName =
      DEMO_CAMERAS.find((c) => c.id === slot.cameraId)?.name ?? slot.cameraId;

    if (!job) {
      validationErrors.push(`${camName}: no uploaded & analysed video job found.`);
    } else if (job.status === "queued" || job.status === "processing") {
      validationErrors.push(`${camName}: video analysis is still in progress.`);
    } else if (job.status === "failed") {
      validationErrors.push(
        `${camName}: video analysis failed (${job.error || "unreadable clip"}).`
      );
    } else if (!job.results || (job.analysisParameters?.sampledFrameCount ?? 0) < 1) {
      validationErrors.push(`${camName}: insufficient decoded frames for correlation.`);
    }
  }

  const comparisons: string[] = [];
  if (orderedJobs.length >= 3 && validationErrors.length === 0) {
    for (let i = 0; i < orderedJobs.length - 1; i++) {
      const up = orderedJobs[i];
      const down = orderedJobs[i + 1];
      const upRes = up.job!.results!;
      const downRes = down.job!.results!;
      const upName =
        DEMO_CAMERAS.find((c) => c.id === up.slot.cameraId)?.name ?? up.slot.cameraId;
      const downName =
        DEMO_CAMERAS.find((c) => c.id === down.slot.cameraId)?.name ??
        down.slot.cameraId;

      const upTrend = upRes.speedMetrics?.relativeMovementTrend ?? "insufficient_data";
      const downTrend =
        downRes.speedMetrics?.relativeMovementTrend ?? "insufficient_data";
      const upDensity = upRes.densityAndClustering?.meanVehiclesPerFrame ?? 0;
      const downDensity = downRes.densityAndClustering?.meanVehiclesPerFrame ?? 0;

      comparisons.push(
        `Upstream (${upName}: ${upTrend}, mean ${upDensity} vehicles/frame) -> Downstream (${downName}: ${downTrend}, mean ${downDensity} vehicles/frame).`
      );

      if (
        (upTrend === "accelerating" || upTrend === "steady") &&
        (downTrend === "slowing" ||
          downTrend === "sudden_slowing" ||
          downTrend === "stationary" ||
          downRes.densityAndClustering?.queueFormationDetected)
      ) {
        comparisons.push(
          `Risk transition detected: steady/fast upstream traffic (${upName}) approaching slowing/queued downstream traffic (${downName}).`
        );
      }

      if (
        !upRes.temporalAnalysis?.visibilityDegraded &&
        downRes.temporalAnalysis?.visibilityDegraded
      ) {
        comparisons.push(
          `Visual contrast degradation appears downstream at ${downName} while ${upName} remains clearer.`
        );
      }
    }
  }

  return {
    orderedJobs,
    allValidated: validationErrors.length === 0 && orderedJobs.length >= 3,
    validationErrors,
    comparisons,
  };
}
