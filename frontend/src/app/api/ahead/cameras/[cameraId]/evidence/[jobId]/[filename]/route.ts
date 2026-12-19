import fs from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/ahead/auth";
import { isDatabaseConfigured } from "@/lib/ahead/db";
import { getJobFromStore } from "@/lib/ahead/repository";
import { canAccessCamera } from "@/lib/ahead/scope";
import { JOBS_DIR, readJob, safeId } from "@/lib/ahead/video-storage";

export async function GET(
  _request: Request,
  context: {
    params: Promise<{ cameraId: string; jobId: string; filename: string }>;
  }
) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const { cameraId, jobId, filename } = await context.params;
  if (!(await canAccessCamera(session, cameraId))) {
    return NextResponse.json({ error: "Access denied for this camera." }, { status: 403 });
  }

  const job =
    (await readJob(jobId)) ??
    (isDatabaseConfigured() ? await getJobFromStore(jobId) : null);
  if (!job || job.cameraId !== safeId(cameraId)) {
    return NextResponse.json({ error: "Evidence frame not found." }, { status: 404 });
  }

  const cleanName = path.basename(filename);
  if (!cleanName.endsWith(".jpg")) {
    return NextResponse.json({ error: "Invalid evidence filename." }, { status: 400 });
  }

  const filePath = path.join(JOBS_DIR, safeId(jobId), "evidence", cleanName);
  try {
    const bytes = await fs.readFile(filePath);
    return new NextResponse(bytes, {
      status: 200,
      headers: {
        "Content-Type": "image/jpeg",
        "Content-Length": String(bytes.byteLength),
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch {
    const remoteUrl = process.env.VIDEO_ANALYSIS_API_URL?.trim()?.replace(/\/$/, "");
    if (remoteUrl) {
      const apiKey = process.env.VIDEO_API_KEY?.trim();
      const response = await fetch(
        `${remoteUrl}/api/video/jobs/${encodeURIComponent(safeId(jobId))}/evidence/${encodeURIComponent(cleanName)}`,
        {
          headers: apiKey ? { "X-Video-API-Key": apiKey } : {},
          cache: "no-store",
        }
      );
      if (response.ok) {
        const bytes = await response.arrayBuffer();
        return new NextResponse(bytes, {
          status: 200,
          headers: {
            "Content-Type": "image/jpeg",
            "Cache-Control": "private, max-age=3600",
          },
        });
      }
    }
    return NextResponse.json({ error: "Evidence file missing." }, { status: 404 });
  }
}
