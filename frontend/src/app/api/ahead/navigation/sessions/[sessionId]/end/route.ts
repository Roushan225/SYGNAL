import { NextResponse } from "next/server";
import { getOperationsState, saveRouteSession } from "@/lib/ahead/operations-store";

export async function POST(
  _request: Request,
  context: { params: Promise<{ sessionId: string }> }
) {
  const { sessionId } = await context.params;
  const session = getOperationsState().sessions.get(sessionId);
  if (!session) {
    return NextResponse.json({ error: "Session not found." }, { status: 404 });
  }
  session.status = "ended";
  session.endedAt = new Date().toISOString();
  session.updatedAt = session.endedAt;
  await saveRouteSession(session);
  return NextResponse.json({ session });
}
