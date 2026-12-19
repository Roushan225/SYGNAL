import fs from "node:fs/promises";
import path from "node:path";
import type { DevClipMetadata, VideoAnalysisJob } from "@/lib/ahead/types";

export const STORAGE_ROOT =
  process.env.AHEAD_STORAGE_DIR || "/tmp/ahead-storage";
export const CLIPS_DIR = path.join(STORAGE_ROOT, "clips");
export const JOBS_DIR = path.join(STORAGE_ROOT, "jobs");
export const CAMERA_JOB_INDEX_DIR = path.join(STORAGE_ROOT, "camera-jobs");

export const MAX_CLIP_BYTES = 50 * 1024 * 1024; // 50 MB

export function safeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, "");
}

export function detectVideoContainer(buffer: Buffer): string | null {
  if (buffer.length < 12) return null;
  const atom = buffer.subarray(4, 8).toString("ascii");
  if (atom === "ftyp" || atom === "moov" || atom === "mdat" || atom === "wide") {
    return "mp4/mov";
  }
  if (
    buffer[0] === 0x1a &&
    buffer[1] === 0x45 &&
    buffer[2] === 0xdf &&
    buffer[3] === 0xa3
  ) {
    return "webm/mkv";
  }
  if (
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 11).toString("ascii") === "AVI"
  ) {
    return "avi";
  }
  return null;
}

export async function readClipMetadata(
  cameraId: string
): Promise<DevClipMetadata | null> {
  const id = safeId(cameraId);
  try {
    const raw = await fs.readFile(path.join(CLIPS_DIR, `${id}.json`), "utf8");
    return JSON.parse(raw) as DevClipMetadata;
  } catch {
    return null;
  }
}

export function getClipFilePath(meta: DevClipMetadata): string {
  const file = path.basename(meta.storedFileName || `${safeId(meta.cameraId)}.mp4`);
  return path.join(CLIPS_DIR, file);
}

export async function readJob(jobId: string): Promise<VideoAnalysisJob | null> {
  const id = safeId(jobId);
  try {
    const raw = await fs.readFile(path.join(JOBS_DIR, id, "job.json"), "utf8");
    return JSON.parse(raw) as VideoAnalysisJob;
  } catch {
    return null;
  }
}

export async function writeJob(job: VideoAnalysisJob): Promise<void> {
  const id = safeId(job.jobId);
  const dir = path.join(JOBS_DIR, id);
  await fs.mkdir(dir, { recursive: true });
  const target = path.join(dir, "job.json");
  const tmp = `${target}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(job, null, 2), "utf8");
  await fs.rename(tmp, target);
}

export async function getLatestJobForCamera(
  cameraId: string
): Promise<VideoAnalysisJob | null> {
  const id = safeId(cameraId);
  try {
    const raw = await fs.readFile(
      path.join(CAMERA_JOB_INDEX_DIR, `${id}.json`),
      "utf8"
    );
    const { latestJobId } = JSON.parse(raw) as { latestJobId?: string };
    if (!latestJobId) return null;
    return readJob(latestJobId);
  } catch {
    return null;
  }
}

export async function setLatestJobForCamera(
  cameraId: string,
  jobId: string
): Promise<void> {
  const id = safeId(cameraId);
  await fs.mkdir(CAMERA_JOB_INDEX_DIR, { recursive: true });
  await fs.writeFile(
    path.join(CAMERA_JOB_INDEX_DIR, `${id}.json`),
    JSON.stringify({ latestJobId: safeId(jobId) }),
    "utf8"
  );
}

export async function clearLatestJobForCamera(cameraId: string): Promise<void> {
  const id = safeId(cameraId);
  await fs.rm(path.join(CAMERA_JOB_INDEX_DIR, `${id}.json`), { force: true }).catch(() => {});
}
