import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/ahead/auth";
import {
  analyzeZoneWeatherWithGroq,
  readCachedGroqWeather,
} from "@/lib/ahead/groq-weather";
import { recordAuditToStore } from "@/lib/ahead/repository";
import { canAccessControlRoom, canAccessZone } from "@/lib/ahead/scope";
import { getZoneByIdOrCustom, getZoneWeather } from "@/lib/ahead/weather";

export async function GET(
  _request: Request,
  context: { params: Promise<{ zoneId: string }> }
) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  if (!canAccessControlRoom(session.role)) {
    return NextResponse.json({ error: "Access denied." }, { status: 403 });
  }

  const { zoneId } = await context.params;
  if (session.role === "zone_operator" && !(await canAccessZone(session, zoneId))) {
    return NextResponse.json({ error: "Zone access denied." }, { status: 403 });
  }

  const cached = await readCachedGroqWeather(zoneId);
  return NextResponse.json({ analysis: cached });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ zoneId: string }> }
) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  if (!canAccessControlRoom(session.role)) {
    return NextResponse.json({ error: "Access denied." }, { status: 403 });
  }

  const { zoneId } = await context.params;
  const zone = await getZoneByIdOrCustom(zoneId);
  if (!zone) {
    return NextResponse.json({ error: "Zone not found." }, { status: 404 });
  }
  if (session.role === "zone_operator" && !(await canAccessZone(session, zoneId))) {
    return NextResponse.json({ error: "Zone access denied." }, { status: 403 });
  }

  const body = (await request.json().catch(() => ({}))) as {
    forceRefresh?: boolean;
  };

  const weather = await getZoneWeather(zoneId, {
    forceRefresh: Boolean(body.forceRefresh),
  });
  if (!weather) {
    return NextResponse.json({ error: "Weather observation not found." }, { status: 404 });
  }

  try {
    const analysis = await analyzeZoneWeatherWithGroq(weather, {
      forceRefresh: Boolean(body.forceRefresh),
    });
    await recordAuditToStore({
      actor: session.name,
      action: "Weather Safety Analysis Generated (Groq)",
      zoneId,
      details: `Risk: ${analysis.riskLevel}, Confidence: ${analysis.confidence}, Model: ${analysis.modelUsed}`,
      dataSource: "Actual API Data",
    });
    return NextResponse.json({ weather, analysis });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Groq weather analysis failed.",
        weather,
      },
      { status: 502 }
    );
  }
}
