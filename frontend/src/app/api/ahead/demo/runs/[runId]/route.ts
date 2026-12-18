import { NextResponse } from "next/server";
import {
  getOperationsState,
  listHazards,
  listObservations,
  listTraceForRun,
  listWarnings,
} from "@/lib/ahead/operations-store";
import { getSimulationById } from "@/lib/ahead/simulation-service";

export async function GET(
  _request: Request,
  context: { params: Promise<{ runId: string }> }
) {
  const { runId } = await context.params;
  const run = await getSimulationById(runId);
  if (!run) {
    return NextResponse.json(
      { error: `Simulation run "${runId}" not found.` },
      { status: 404 }
    );
  }
  const state = getOperationsState();
  const session = run.sessionId ? state.sessions.get(run.sessionId) ?? null : null;

  return NextResponse.json({
    run,
    session,
    observations: listObservations(runId, 80),
    hazards: listHazards(runId),
    warnings: listWarnings({ runId }),
    trace: listTraceForRun(runId),
  });
}
