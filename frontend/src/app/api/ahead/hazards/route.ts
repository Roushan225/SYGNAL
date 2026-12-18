import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/ahead/auth";
import { processCameraObservation } from "@/lib/ahead/hazard-engine";
import { listHazards, listObservations, listWarnings } from "@/lib/ahead/operations-store";
import { canAccessControlRoom } from "@/lib/ahead/scope";
import type { DataSourceType, HazardCategory } from "@/lib/ahead/types";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const runId = url.searchParams.get("runId");
  return NextResponse.json({
    observations: listObservations(runId, 60),
    hazards: listHazards(runId),
    warnings: listWarnings({ runId }),
  });
}

/**
 * Accepts a non-simulation observation into the pipeline.
 * ALWAYS enforces the human operator approval gate (verifiedSimulationRunId is null).
 */
export async function POST(request: Request) {
  const session = await getServerSession();
  if (!session || !canAccessControlRoom(session.role)) {
    return NextResponse.json(
      { error: "Authorized control-room session required to submit observations." },
      { status: session ? 403 : 401 }
    );
  }

  const body = (await request.json().catch(() => ({}))) as {
    cameraId?: string;
    segmentId?: string;
    direction?: string;
    observedAt?: string;
    sourceType?: DataSourceType;
    hazardCategory?: HazardCategory;
    fogIndicator?: "clear" | "haze" | "dense_fog" | "unknown";
    imageQuality?: "good" | "degraded" | "unusable";
    relativeMovement?: "fast" | "slowing" | "stationary" | "unknown";
    vehicleDensity?: "low" | "moderate" | "high" | "unknown";
    score?: number;
    confidence?: number;
    evidenceRef?: string | null;
    note?: string;
  };

  if (!body.cameraId || !body.segmentId || !body.hazardCategory) {
    return NextResponse.json(
      { error: "cameraId, segmentId, and hazardCategory are required." },
      { status: 400 }
    );
  }

  const result = await processCameraObservation({
    cameraId: body.cameraId,
    segmentId: body.segmentId,
    direction: body.direction,
    observedAt: body.observedAt ?? new Date().toISOString(),
    sourceType: body.sourceType ?? "uploaded_dev_clip",
    hazardCategory: body.hazardCategory,
    fogIndicator: body.fogIndicator ?? "unknown",
    imageQuality: body.imageQuality ?? "good",
    relativeMovement: body.relativeMovement ?? "unknown",
    vehicleDensity: body.vehicleDensity ?? "unknown",
    score: Number(body.score ?? 0.5),
    confidence: Number(body.confidence ?? 0.5),
    evidenceRef: body.evidenceRef ?? null,
    note: body.note,
    verifiedSimulationRunId: null, // ALWAYS null on HTTP ingest -> real approval gate!
  });

  return NextResponse.json(result, { status: 201 });
}
