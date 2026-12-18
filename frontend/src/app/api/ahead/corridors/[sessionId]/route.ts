import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/ahead/auth";
import { canAccessControlRoom, canAccessZone } from "@/lib/ahead/scope";
import { collectAndValidateCorridorJobs } from "@/lib/ahead/corridor";
import { runGroqCorridorReasoning } from "@/lib/ahead/groq-engine";
import {
  getCorridorFromStore,
  persistCorridorToStore,
  recordAuditToStore,
} from "@/lib/ahead/repository";
import type {
  CorridorSession,
  GroqRecommendationItem,
  RecommendationDecision,
  VideoAnalysisJob,
} from "@/lib/ahead/types";
import { getZoneWeather } from "@/lib/ahead/weather";

export async function GET(
  _request: Request,
  context: { params: Promise<{ sessionId: string }> }
) {
  const userSession = await getServerSession();
  if (!userSession) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  if (!canAccessControlRoom(userSession.role)) {
    return NextResponse.json({ error: "Access denied." }, { status: 403 });
  }

  const { sessionId } = await context.params;
  const corridor = await getCorridorFromStore(sessionId);
  if (!corridor) {
    return NextResponse.json({ error: "Corridor session not found." }, { status: 404 });
  }
  if (
    userSession.role === "zone_operator" &&
    !(await canAccessZone(userSession, corridor.zoneId))
  ) {
    return NextResponse.json({ error: "Zone access denied." }, { status: 403 });
  }

  const { orderedJobs, allValidated, validationErrors, comparisons } =
    await collectAndValidateCorridorJobs(corridor);
  const weather = await getZoneWeather(corridor.zoneId);

  const cameraStatuses = orderedJobs.map(({ slot, job }) => ({
    ...slot,
    jobId: job?.jobId ?? slot.jobId,
    jobStatus: job?.status ?? "missing",
    progressPct: job?.progressPct ?? 0,
    jobError: job?.error ?? null,
    results: job?.results ?? null,
  }));

  return NextResponse.json({
    session: {
      ...corridor,
      weather,
      upstreamToDownstreamSummary: {
        orderedCameraIds: orderedJobs.map((o) => o.slot.cameraId),
        comparisons,
        allCamerasValidated: allValidated,
        validationErrors,
      },
    },
    cameraStatuses,
  });
}

export async function POST(
  _request: Request,
  context: { params: Promise<{ sessionId: string }> }
) {
  const userSession = await getServerSession();
  if (!userSession) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  if (!canAccessControlRoom(userSession.role)) {
    return NextResponse.json({ error: "Access denied." }, { status: 403 });
  }

  const { sessionId } = await context.params;
  const corridor = await getCorridorFromStore(sessionId);
  if (!corridor) {
    return NextResponse.json({ error: "Corridor session not found." }, { status: 404 });
  }
  if (
    userSession.role === "zone_operator" &&
    !(await canAccessZone(userSession, corridor.zoneId))
  ) {
    return NextResponse.json({ error: "Zone access denied." }, { status: 403 });
  }

  const { orderedJobs, allValidated, validationErrors, comparisons } =
    await collectAndValidateCorridorJobs(corridor);

  if (!allValidated) {
    return NextResponse.json(
      {
        error:
          "Cannot generate corridor analysis until all three cameras have completed, valid video analysis.",
        validationErrors,
      },
      { status: 400 }
    );
  }

  const weather = await getZoneWeather(corridor.zoneId, { forceRefresh: true });

  const validatedPairs = orderedJobs.map(({ slot, job }) => ({
    slot: { ...slot, jobId: job!.jobId },
    job: job as VideoAnalysisJob,
  }));

  try {
    const groqAssessment = await runGroqCorridorReasoning({
      session: corridor,
      weather,
      orderedJobs: validatedPairs,
      comparisons,
    });

    const updated: CorridorSession = {
      ...corridor,
      status: "completed",
      cameras: validatedPairs.map((p) => p.slot),
      weather,
      upstreamToDownstreamSummary: {
        orderedCameraIds: validatedPairs.map((p) => p.slot.cameraId),
        comparisons,
        allCamerasValidated: true,
        validationErrors: [],
      },
      groqAssessment,
      error: null,
    };

    await persistCorridorToStore(updated);
    await recordAuditToStore({
      actor: userSession.name,
      action: "Corridor Risk Assessment Generated (Groq)",
      zoneId: corridor.zoneId,
      sessionId: corridor.sessionId,
      details: `Severity: ${groqAssessment.riskSeverity}, Confidence: ${groqAssessment.confidence}, Model: ${groqAssessment.modelUsed}`,
      dataSource: "Actual API Data",
    });
    return NextResponse.json({ session: updated });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Groq reasoning failed.";
    const failedSession: CorridorSession = {
      ...corridor,
      status: "failed",
      weather,
      upstreamToDownstreamSummary: {
        orderedCameraIds: validatedPairs.map((p) => p.slot.cameraId),
        comparisons,
        allCamerasValidated: true,
        validationErrors: [],
      },
      error: message,
    };
    await persistCorridorToStore(failedSession);
    return NextResponse.json({ error: message, session: failedSession }, { status: 502 });
  }
}

const VALID_DECISIONS = new Set<RecommendationDecision>([
  "in_progress",
  "completed",
  "dismissed",
]);

const FINAL_DECISIONS = new Set<RecommendationDecision>([
  "completed",
  "dismissed",
  "approved",
  "rejected",
]);

export async function PATCH(
  request: Request,
  context: { params: Promise<{ sessionId: string }> }
) {
  const userSession = await getServerSession();
  if (!userSession) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  if (!canAccessControlRoom(userSession.role)) {
    return NextResponse.json({ error: "Access denied." }, { status: 403 });
  }

  const { sessionId } = await context.params;
  const corridor = await getCorridorFromStore(sessionId);
  if (!corridor || !corridor.groqAssessment) {
    return NextResponse.json(
      { error: "Corridor assessment not found." },
      { status: 404 }
    );
  }
  if (
    userSession.role === "zone_operator" &&
    !(await canAccessZone(userSession, corridor.zoneId))
  ) {
    return NextResponse.json({ error: "Zone access denied." }, { status: 403 });
  }

  const body = (await request.json().catch(() => ({}))) as {
    recommendationId?: string;
    decision?: RecommendationDecision;
    operatorNote?: string;
  };

  if (
    !body.recommendationId ||
    !body.decision ||
    !VALID_DECISIONS.has(body.decision)
  ) {
    return NextResponse.json({ error: "Invalid decision payload." }, { status: 400 });
  }

  const trimmedNote = typeof body.operatorNote === "string" ? body.operatorNote.trim().slice(0, 300) : "";
  if (body.decision === "dismissed" && !trimmedNote) {
    return NextResponse.json(
      { error: "Please provide a short reason for dismissing this recommendation." },
      { status: 400 }
    );
  }

  const allItems = [
    ...corridor.groqAssessment.recommendedImmediateMeasures,
    ...corridor.groqAssessment.recommendedPreventiveMeasures,
    ...corridor.groqAssessment.suggestedAuthorityActions,
  ];
  const targetItem = allItems.find((item) => item.id === body.recommendationId);
  if (!targetItem) {
    return NextResponse.json({ error: "Recommendation not found." }, { status: 404 });
  }
  if (FINAL_DECISIONS.has(targetItem.decision)) {
    return NextResponse.json(
      { error: `Action is already ${targetItem.decision} and cannot be changed.` },
      { status: 409 }
    );
  }
  if (targetItem.decision === body.decision) {
    return NextResponse.json({ session: corridor });
  }

  const updateList = (list: GroqRecommendationItem[]): GroqRecommendationItem[] =>
    list.map((item) =>
      item.id === body.recommendationId
        ? {
            ...item,
            decision: body.decision!,
            decidedBy: userSession.name,
            decidedAt: new Date().toISOString(),
            operatorNote: trimmedNote || item.operatorNote,
          }
        : item
    );

  const updated: CorridorSession = {
    ...corridor,
    groqAssessment: {
      ...corridor.groqAssessment,
      recommendedImmediateMeasures: updateList(
        corridor.groqAssessment.recommendedImmediateMeasures
      ),
      recommendedPreventiveMeasures: updateList(
        corridor.groqAssessment.recommendedPreventiveMeasures
      ),
      suggestedAuthorityActions: updateList(
        corridor.groqAssessment.suggestedAuthorityActions
      ),
    },
  };

  await persistCorridorToStore(updated);
  const tag =
    body.decision === "completed"
      ? "[COMPLETED] Action Marked as Done"
      : body.decision === "in_progress"
      ? "[IN_PROGRESS] Action Marked In Progress"
      : "[DISMISSED] Action Dismissed";
  await recordAuditToStore({
    actor: userSession.name,
    action: tag,
    zoneId: corridor.zoneId,
    sessionId: corridor.sessionId,
    details: `"${targetItem.action}" (${body.recommendationId}) -> ${body.decision.toUpperCase()}${
      trimmedNote ? ` · Note/Reason: ${trimmedNote}` : ""
    }`,
    dataSource: "Operator-Reported",
  });
  return NextResponse.json({ session: updated });
}
