import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/ahead/auth";
import { reviewHazardDecision } from "@/lib/ahead/hazard-engine";
import { canAccessControlRoom } from "@/lib/ahead/scope";

export async function POST(
  request: Request,
  context: { params: Promise<{ hazardId: string }> }
) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  if (!canAccessControlRoom(session.role)) {
    return NextResponse.json(
      { error: "Only highway admins or zone operators can approve or resolve hazards." },
      { status: 403 }
    );
  }

  const { hazardId } = await context.params;
  const body = (await request.json().catch(() => ({}))) as {
    decision?: string;
    operatorNote?: string;
  };

  if (
    body.decision !== "approve" &&
    body.decision !== "dismiss" &&
    body.decision !== "resolve"
  ) {
    return NextResponse.json(
      { error: "decision must be approve, dismiss, or resolve." },
      { status: 400 }
    );
  }

  const result = await reviewHazardDecision({
    hazardId,
    decision: body.decision,
    actor: session.name,
    operatorNote: body.operatorNote,
  });

  if (!result) {
    return NextResponse.json({ error: "Hazard not found." }, { status: 404 });
  }

  return NextResponse.json(result);
}
