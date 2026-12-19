import { NextResponse } from "next/server";
import { acknowledgeWarning } from "@/lib/ahead/hazard-engine";
import { listWarnings } from "@/lib/ahead/operations-store";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const sessionId = url.searchParams.get("sessionId");
  const runId = url.searchParams.get("runId");
  return NextResponse.json({
    warnings: listWarnings({ sessionId, runId }),
  });
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { warningId?: string };
  if (!body.warningId) {
    return NextResponse.json({ error: "warningId is required." }, { status: 400 });
  }
  const warning = await acknowledgeWarning(body.warningId);
  if (!warning) {
    return NextResponse.json({ error: "Warning not found." }, { status: 404 });
  }
  return NextResponse.json({ warning });
}
