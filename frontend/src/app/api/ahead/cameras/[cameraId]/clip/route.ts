import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/ahead/auth";
import { isDatabaseConfigured, queryDb } from "@/lib/ahead/db";
import {
  deleteClipsForCameraInDb,
  getCameraById,
  getLatestClipFromDb,
  recordAuditToStore,
} from "@/lib/ahead/repository";
import {
  deleteClipFromS3,
  getClipFromS3,
  isS3Configured,
  uploadClipToS3,
} from "@/lib/ahead/s3";
import { canAccessCamera } from "@/lib/ahead/scope";
import type { DevClipMetadata } from "@/lib/ahead/types";
import {
  clearLatestJobForCamera,
  CLIPS_DIR,
  detectVideoContainer,
  getClipFilePath,
  MAX_CLIP_BYTES,
  readClipMetadata,
  safeId,
} from "@/lib/ahead/video-storage";

const ALLOWED_EXTENSIONS = new Set([".mp4", ".webm", ".mov", ".m4v"]);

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

  const meta = isDatabaseConfigured()
    ? await getLatestClipFromDb(cameraId)
    : await readClipMetadata(cameraId);
  if (!meta) {
    return NextResponse.json({ clip: null });
  }

  const url = new URL(request.url);
  if (url.searchParams.get("stream") === "1") {
    try {
      const bytes =
        meta.storageBackend === "s3" && meta.s3Key && isS3Configured()
          ? await getClipFromS3(meta.s3Key)
          : await fs.readFile(getClipFilePath(meta));

      return new NextResponse(new Uint8Array(bytes), {
        status: 200,
        headers: {
          "Content-Type": meta.mimeType,
          "Content-Length": String(bytes.byteLength),
          "Cache-Control": "no-store",
        },
      });
    } catch (err) {
      return NextResponse.json(
        {
          error:
            err instanceof Error
              ? `Could not stream clip: ${err.message}`
              : "Uploaded video file is missing.",
        },
        { status: 404 }
      );
    }
  }

  return NextResponse.json({ clip: meta });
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

  const formData = await request.formData();
  const file = formData.get("clip");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Please select a video file to upload." }, { status: 400 });
  }

  if (file.size <= 0) {
    return NextResponse.json({ error: "Uploaded file is empty (0 bytes)." }, { status: 400 });
  }

  if (file.size > MAX_CLIP_BYTES) {
    return NextResponse.json(
      { error: "Video exceeds the 50 MB upload limit." },
      { status: 400 }
    );
  }

  const rawExt = path.extname(file.name).toLowerCase();
  const ext = ALLOWED_EXTENSIONS.has(rawExt) ? rawExt : ".mp4";
  const buffer = Buffer.from(await file.arrayBuffer());

  const container = detectVideoContainer(buffer);
  if (!container) {
    return NextResponse.json(
      {
        error:
          "Unsupported or corrupt video file. Please upload a valid MP4, MOV, or WebM clip.",
      },
      { status: 400 }
    );
  }

  const id = safeId(cameraId);
  const uploadUuid = crypto.randomUUID();
  const storedFileName = `${id}-${uploadUuid}${ext}`;
  await fs.mkdir(CLIPS_DIR, { recursive: true });

  const previous = await readClipMetadata(id);
  if (previous) {
    await fs.rm(getClipFilePath(previous), { force: true }).catch(() => {});
    if (previous.s3Key && isS3Configured()) {
      await deleteClipFromS3(previous.s3Key).catch(() => {});
    }
  }

  // Always stage locally for OpenCV/YOLO worker, and upload to Amazon S3 when configured
  await fs.writeFile(path.join(CLIPS_DIR, storedFileName), buffer);
  // Invalidate any previous analysis job for this camera when a new clip is uploaded
  await clearLatestJobForCamera(id);

  const safeDisplayName = path.basename(file.name).replace(/[^\w.\- ()]/g, "_");
  const mimeType =
    container === "webm/mkv"
      ? "video/webm"
      : ext === ".mov"
      ? "video/quicktime"
      : "video/mp4";

  let storageBackend: "s3" | "local" = "local";
  let s3Bucket: string | undefined;
  let s3Key: string | undefined;
  let s3Warning: string | undefined;

  if (isS3Configured()) {
    try {
      const uploaded = await uploadClipToS3({
        key: `ahead/clips/${id}/${storedFileName}`,
        body: buffer,
        contentType: mimeType,
      });
      storageBackend = "s3";
      s3Bucket = uploaded.bucket;
      s3Key = uploaded.key;
    } catch (s3Err) {
      s3Warning =
        s3Err instanceof Error
          ? `S3 upload skipped (${s3Err.message}); using local clip storage + RDS metadata.`
          : "S3 upload failed; using local clip storage + RDS metadata.";
      console.warn(`[ahead/clip] ${s3Warning}`);
    }
  }

  const meta: DevClipMetadata = {
    cameraId: id,
    fileName: safeDisplayName,
    storedFileName,
    storageBackend,
    s3Bucket,
    s3Key,
    container,
    mimeType,
    sizeBytes: file.size,
    uploadedAt: new Date().toISOString(),
    url: `/api/ahead/cameras/${id}/clip?stream=1&v=${Date.now()}`,
  };
  await fs.writeFile(
    path.join(CLIPS_DIR, `${id}.json`),
    JSON.stringify(meta, null, 2),
    "utf8"
  );

  if (isDatabaseConfigured()) {
    await queryDb(
      `INSERT INTO camera_uploads (
        id, camera_id, file_name, stored_file_name, storage_backend,
        s3_bucket, s3_key, container, mime_type, size_bytes, uploaded_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [
        `upl-${uploadUuid.slice(0, 8)}`,
        id,
        safeDisplayName,
        storedFileName,
        storageBackend,
        s3Bucket ?? null,
        s3Key ?? null,
        container,
        mimeType,
        file.size,
        meta.uploadedAt,
      ]
    );
  }

  const cam = await getCameraById(id);
  await recordAuditToStore({
    actor: session.name,
    action: "Camera Clip Uploaded",
    zoneId: cam?.zoneId ?? "zone-a",
    details: `${id.toUpperCase()}: uploaded ${safeDisplayName} (${storageBackend} storage).`,
    dataSource: "Uploaded Video Analysis",
  });

  return NextResponse.json({ clip: meta, s3Warning: s3Warning ?? null });
}

export async function DELETE(
  _request: Request,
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
  const meta = (await getLatestClipFromDb(id)) ?? (await readClipMetadata(id));
  if (meta) {
    await fs.rm(getClipFilePath(meta), { force: true });
    await fs.rm(path.join(CLIPS_DIR, `${id}.json`), { force: true });
    await clearLatestJobForCamera(id);
    if (meta.s3Key && isS3Configured()) {
      await deleteClipFromS3(meta.s3Key).catch(() => {});
    }
  }
  await deleteClipsForCameraInDb(id);
  const cam = await getCameraById(id);
  await recordAuditToStore({
    actor: session.name,
    action: "Camera Clip Removed",
    zoneId: cam?.zoneId ?? "zone-a",
    details: `${id.toUpperCase()}: uploaded clip cleared by operator.`,
    dataSource: "Operator-Reported",
  });
  return NextResponse.json({ ok: true });
}
