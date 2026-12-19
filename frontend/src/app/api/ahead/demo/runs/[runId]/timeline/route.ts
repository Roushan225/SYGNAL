import { NextResponse } from "next/server";
import { listTraceForRun } from "@/lib/ahead/operations-store";

export async function GET(
  _request: Request,
  context: { params: Promise<{ runId: string }> }
) {
  const { runId } = await context.params;
  return NextResponse.json({
    simulationRunId: runId,
    trace: listTraceForRun(runId),
  });
}
