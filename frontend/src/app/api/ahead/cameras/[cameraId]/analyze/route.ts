import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/ahead/auth";
import { isDatabaseConfigured } from "@/lib/ahead/db";
import {
  getCameraById,
  getJobFromStore,
  getLatestCameraJobFromStore,
  persistJobToStore,
  recordAuditToStore,
} from "@/lib/ahead/repository";
import { canAccessCamera } from "@/lib/ahead/scope";
import type { OperatorReviewStatus, VideoAnalysisJob } from "@/lib/ahead/types";
import {
  getClipFilePath,
  getLatestJobForCamera,
  JOBS_DIR,
  readClipMetadata,
  readJob,
  safeId,
  setLatestJobForCamera,
  writeJob,
} from "@/lib/ahead/video-storage";

const ANALYSIS_TIMEOUT_MS = 120_000;

function resolveBackendPaths() {
  const repoRoot = path.resolve(process.cwd(), "..");
  const pythonBin =
    process.env.AHEAD_PYTHON_BIN ||
    path.join(repoRoot, "backend", ".venv", "bin", "python");
  const scriptPath = path.join(repoRoot, "backend", "video_analyzer.py");
  const modelPath =
    process.env.AHEAD_YOLO_MODEL_PATH ||
    path.join(repoRoot, "backend", "models", "yolov8n.pt");
  return { pythonBin, scriptPath, modelPath };
}

export async function GET(
  request: Request,
  context: { params: Promise<{ cameraId: string }> }
) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const { cameraId } = await context.params;
  if (!(await canAccessCamera(session, cameraId))) {
    return NextResponse.json({ error: "Access denied for this camera." }, { status: 403 });
  }

  const url = new URL(request.url);
  const jobId = url.searchParams.get("jobId");
  let job: VideoAnalysisJob | null = null;
  if (isDatabaseConfigured()) {
    const dbJob = jobId
      ? await getJobFromStore(jobId)
      : await getLatestCameraJobFromStore(cameraId);
    if (dbJob && (dbJob.status === "queued" || dbJob.status === "processing")) {
      job = (await readJob(dbJob.jobId)) ?? dbJob;
    } else {
      job = dbJob;
    }
  } else {
    job = jobId
      ? await readJob(jobId)
      : await getLatestJobForCamera(cameraId);
  }

  if (job && job.cameraId !== safeId(cameraId)) {
    return NextResponse.json({ error: "Job does not belong to this camera." }, { status: 403 });
  }

  return NextResponse.json({ job: job ?? null });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ cameraId: string }> }
) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const { cameraId } = await context.params;
  if (!(await canAccessCamera(session, cameraId))) {
    return NextResponse.json({ error: "Access denied for this camera." }, { status: 403 });
  }

  const id = safeId(cameraId);
  const clip = await readClipMetadata(id);
  if (!clip) {
    return NextResponse.json(
      { error: "Upload a video clip before starting analysis." },
      { status: 400 }
    );
  }

  const clipPath = getClipFilePath(clip);
  if (!fs.existsSync(clipPath)) {
    return NextResponse.json(
      { error: "Uploaded video file is missing on server. Please upload it again." },
      { status: 404 }
    );
  }

  // Concurrency guard: return existing active job if one is genuinely running (< 130s old)
  const existing = isDatabaseConfigured()
    ? await getLatestCameraJobFromStore(id)
    : await getLatestJobForCamera(id);
  if (
    existing &&
    (existing.status === "queued" || existing.status === "processing")
  ) {
    const ageMs = Date.now() - new Date(existing.createdAt).getTime();
    if (Number.isFinite(ageMs) && ageMs < 130_000) {
      return NextResponse.json({ job: existing, alreadyRunning: true });
    }
    await persistJobToStore({
      ...existing,
      status: "failed",
      finishedAt: new Date().toISOString(),
      error: "Previous analysis job was interrupted or timed out. Starting a new run.",
      technicalError: "Stale job exceeded 130s recovery window.",
    });
  }

  const { pythonBin, scriptPath, modelPath } = resolveBackendPaths();
  if (
    !fs.existsSync(/*turbopackIgnore: true*/ pythonBin) ||
    !fs.existsSync(/*turbopackIgnore: true*/ scriptPath)
  ) {
    return NextResponse.json(
      {
        error:
          "Video analysis runtime (Python/OpenCV/YOLO) is not configured on this server.",
      },
      { status: 503 }
    );
  }

  const body = (await request.json().catch(() => ({}))) as {
    calibrationMetersPerPixel?: number;
    recordingTimestamp?: string;
  };
  const calibrationMpp =
    typeof body.calibrationMetersPerPixel === "number" &&
    body.calibrationMetersPerPixel > 0 &&
    body.calibrationMetersPerPixel < 5
      ? body.calibrationMetersPerPixel
      : null;

  const jobId = `job-${id}-${crypto.randomUUID().slice(0, 8)}`;
  const jobDir = path.join(JOBS_DIR, jobId);
  const evidenceDir = path.join(jobDir, "evidence");
  const jobJsonPath = path.join(jobDir, "job.json");

  const job: VideoAnalysisJob = {
    jobId,
    cameraId: id,
    clipFileName: clip.fileName,
    recordingTimestamp:
      typeof body.recordingTimestamp === "string" && body.recordingTimestamp.trim()
        ? body.recordingTimestamp.trim()
        : clip.uploadedAt,
    status: "queued",
    progressPct: 0,
    createdAt: new Date().toISOString(),
  };

  await writeJob(job);
  await persistJobToStore(job);
  await setLatestJobForCamera(id, jobId);

  const workerArgs = [
    scriptPath,
    "--input",
    clipPath,
    "--output-dir",
    evidenceDir,
    "--job-json",
    jobJsonPath,
    "--model",
    modelPath,
    "--sample-interval-sec",
    "1.0",
    "--max-duration-sec",
    "300",
    "--max-sampled-frames",
    "60",
  ];
  if (calibrationMpp !== null) {
    workerArgs.push("--calibration-mpp", String(calibrationMpp));
  }

  const child = spawn(
    /*turbopackIgnore: true*/ pythonBin,
    /*turbopackIgnore: true*/ workerArgs,
    {
      stdio: ["ignore", "pipe", "pipe"],
    }
  );

  let stderr = "";
  child.stderr.on("data", (chunk: Buffer) => {
    stderr += chunk.toString("utf8").slice(-2000);
  });

  const timeoutHandle = setTimeout(() => {
    child.kill("SIGKILL");
    void readJob(jobId).then(async (latest) => {
      if (latest && (latest.status === "queued" || latest.status === "processing")) {
        await persistJobToStore({
          ...latest,
          status: "failed",
          finishedAt: new Date().toISOString(),
          error: "Video analysis timed out before finishing.",
          technicalError: "Process exceeded 120s timeout.",
        });
      }
    });
  }, ANALYSIS_TIMEOUT_MS);

  child.on("close", (code) => {
    clearTimeout(timeoutHandle);
    void readJob(jobId).then(async (latest) => {
      const base = latest ?? job;
      if (
        code !== 0 &&
        base.status !== "failed" &&
        base.status !== "completed" &&
        base.status !== "completed_with_warnings"
      ) {
        await persistJobToStore({
          ...base,
          status: "failed",
          finishedAt: new Date().toISOString(),
          error: "Video analysis failed unexpectedly.",
          technicalError: stderr.trim() || `Worker exited with code ${code}`,
        });
      } else if (latest) {
        await persistJobToStore(latest);
      }
    });
  });

  return NextResponse.json({ job }, { status: 202 });
}

const VALID_REVIEW_STATUSES = new Set<OperatorReviewStatus>([
  "pending_operator_review",
  "confirmed_by_operator",
  "flagged_for_followup",
  "dismissed_by_operator",
]);

export async function PATCH(
  request: Request,
  context: { params: Promise<{ cameraId: string }> }
) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const { cameraId } = await context.params;
  if (!(await canAccessCamera(session, cameraId))) {
    return NextResponse.json({ error: "Access denied for this camera." }, { status: 403 });
  }

  const body = (await request.json().catch(() => ({}))) as {
    jobId?: string;
    reviewStatus?: OperatorReviewStatus;
    operatorNote?: string;
  };

  if (!body.jobId || !body.reviewStatus || !VALID_REVIEW_STATUSES.has(body.reviewStatus)) {
    return NextResponse.json({ error: "Invalid review payload." }, { status: 400 });
  }

  const job = (await readJob(body.jobId)) ?? (await getJobFromStore(body.jobId));
  if (!job || job.cameraId !== safeId(cameraId)) {
    return NextResponse.json({ error: "Analysis job not found." }, { status: 404 });
  }

  const updated: VideoAnalysisJob = {
    ...job,
    reviewStatus: body.reviewStatus,
    operatorNote:
      typeof body.operatorNote === "string"
        ? body.operatorNote.slice(0, 500)
        : job.operatorNote,
    reviewedBy: session.name,
    reviewedAt: new Date().toISOString(),
  };

  await persistJobToStore(updated);
  const cam = await getCameraById(safeId(cameraId));
  await recordAuditToStore({
    actor: session.name,
    action: `Camera Review: ${body.reviewStatus}`,
    zoneId: cam?.zoneId ?? "zone-a",
    details: `${safeId(cameraId).toUpperCase()} job ${body.jobId} marked ${body.reviewStatus}${
      body.operatorNote ? `: ${body.operatorNote.slice(0, 120)}` : ""
    }.`,
    dataSource: "Operator-Reported",
  });
  return NextResponse.json({ job: updated });
}
