import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import AccessDenied from "@/components/ahead/AccessDenied";
import AppShell from "@/components/ahead/AppShell";
import { getDefaultRouteForRole, getServerSession } from "@/lib/ahead/auth";
import { formatIstTimestamp } from "@/lib/ahead/format";
import { listCorridorsFromStore } from "@/lib/ahead/repository";
import { canAccessControlRoom, getScopedDataForSession } from "@/lib/ahead/scope";

async function IncidentsContent() {
  const session = await getServerSession();
  if (!session) redirect("/login");
  if (!canAccessControlRoom(session.role)) {
    return (
      <AccessDenied
        title="Incident Queue Restricted"
        message="Incident queue is restricted to highway administrators and zone operators."
        authorizedHref={getDefaultRouteForRole(session.role, session.scope.zoneIds)}
        authorizedLabel="Return to your workspace"
      />
    );
  }
  const { zones, alerts } = await getScopedDataForSession(session);
  const allowedZoneIds = new Set(zones.map((z) => z.id));
  const allSessions = await listCorridorsFromStore();
  const realHazards = allSessions
    .filter(
      (s) =>
        s.groqAssessment &&
        (session.role === "highway_admin" || allowedZoneIds.has(s.zoneId))
    )
    .flatMap((s) =>
      (s.groqAssessment?.potentialDevelopingHazards ?? []).map((h, i) => ({
        id: `${s.sessionId}-haz-${i}`,
        zoneId: s.zoneId,
        hazard: h.hazard,
        evidence: h.supportingEvidence,
        confidence: h.confidence,
        generatedAt: s.groqAssessment!.generatedAt,
      }))
    );

  return (
    <AppShell session={session} zones={zones} activePath="/dashboard/incidents">
      <div className="space-y-6">
        <h1 className="text-2xl font-semibold text-[#0b1d33]">Incident Queue</h1>

        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-[#0b1d33]">
              Hazards from Uploaded Video &amp; Groq Analysis
            </h2>
            <span className="rounded bg-blue-50 border border-blue-200 px-2 py-0.5 text-[11px] font-semibold text-[#2457d6]">
              Uploaded Video Analysis
            </span>
          </div>
          {realHazards.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-600">
              No hazards detected from uploaded corridor footage yet.
            </div>
          ) : (
            <div className="space-y-2.5">
              {realHazards.map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl border border-slate-200 bg-white p-4 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-[#0b1d33]">{item.hazard}</p>
                    <p className="text-xs text-slate-600">
                      Confidence: {item.confidence} · Evidence: {item.evidence} ·{" "}
                      {formatIstTimestamp(item.generatedAt)}
                    </p>
                  </div>
                  <Link
                    href="/dashboard/risk"
                    className="text-xs font-medium text-[#2457d6] hover:underline"
                  >
                    View Assessment →
                  </Link>
                </div>
              ))}
            </div>
          )}
        </section>

        {alerts.length > 0 && (
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-[#0b1d33]">
                Recorded Highway Incidents
              </h2>
              <span className="rounded bg-slate-100 border border-slate-200 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                RDS Incident Log
              </span>
            </div>
            <div className="space-y-2.5">
              {alerts.map((alert) => (
                <div
                  key={alert.id}
                  className="rounded-xl border border-slate-200 bg-white p-4 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-[#0b1d33]">{alert.title}</p>
                    <p className="text-xs text-slate-600">{alert.summary}</p>
                  </div>
                  <Link
                    href={`/dashboard/corridor?zoneId=${alert.zoneId}`}
                    className="text-xs font-medium text-[#2457d6] hover:underline"
                  >
                    Open Corridor →
                  </Link>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </AppShell>
  );
}

export default function IncidentsPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-slate-500">Loading incidents...</div>}>
      <IncidentsContent />
    </Suspense>
  );
}
