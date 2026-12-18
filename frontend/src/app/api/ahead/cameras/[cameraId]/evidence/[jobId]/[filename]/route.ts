import fs from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/ahead/auth";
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

  const job = await readJob(jobId);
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
    return NextResponse.json({ error: "Evidence file missing." }, { status: 404 });
  }
}
