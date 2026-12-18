import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import AccessDenied from "@/components/ahead/AccessDenied";
import AppShell from "@/components/ahead/AppShell";
import { getDefaultRouteForRole, getServerSession } from "@/lib/ahead/auth";
import { formatIstTimestamp } from "@/lib/ahead/format";
import { listCorridorsFromStore } from "@/lib/ahead/repository";
import { canAccessControlRoom, getScopedDataForSession } from "@/lib/ahead/scope";

async function RiskPageContent() {
  const session = await getServerSession();
  if (!session) redirect("/login");
  if (!canAccessControlRoom(session.role)) {
    return (
      <AccessDenied
        title="Risk Assessment Restricted"
        message="Risk assessments are restricted to highway administrators and zone operators."
        authorizedHref={getDefaultRouteForRole(session.role, session.scope.zoneIds)}
        authorizedLabel="Return to your workspace"
      />
    );
  }

  const { zones } = await getScopedDataForSession(session);
  const allowedZoneIds = new Set(zones.map((z) => z.id));
  const all = await listCorridorsFromStore();
  const completed = all.filter(
    (s) =>
      s.groqAssessment &&
      (session.role === "highway_admin" || allowedZoneIds.has(s.zoneId))
  );

  return (
    <AppShell session={session} zones={zones} activePath="/dashboard/risk">
      <div className="space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div>
            <h1 className="text-2xl font-semibold text-[#0b1d33]">Risk Assessment</h1>
            <p className="text-xs text-slate-600">
              Consolidated Groq A–H operational assessments derived from 3-camera CV + OpenWeather data.
            </p>
          </div>
          <Link
            href="/dashboard/corridor"
            className="rounded-md bg-[#2457d6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1b44ab]"
          >
            New Corridor Analysis →
          </Link>
        </header>

        {completed.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
            No completed Groq corridor assessments yet. Upload 3 camera clips in{" "}
            <Link href="/dashboard/corridor" className="text-[#2457d6] underline">
              Corridor Monitoring
            </Link>{" "}
            and run analysis.
          </div>
        ) : (
          <div className="space-y-6">
            {completed.map((s) => {
              const a = s.groqAssessment!;
              return (
                <article
                  key={s.sessionId}
                  className="rounded-xl border border-slate-200 bg-white p-6 space-y-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                    <div>
                      <span className="rounded bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                        Actual API Data · {a.modelUsed}
                      </span>
                      <h2 className="mt-1 text-lg font-semibold text-[#0b1d33]">{s.title}</h2>
                      <p className="text-xs text-slate-500">
                        Generated: {formatIstTimestamp(a.generatedAt)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="rounded border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-semibold uppercase text-amber-900">
                        Risk: {a.riskSeverity}
                      </span>
                      <span className="rounded border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold uppercase text-slate-700">
                        Confidence: {a.confidence}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      1. Executive Intelligence Brief
                    </h3>
                    <p className="text-sm text-[#0b1d33] leading-relaxed">
                      {a.executiveAssessment}
                    </p>
                    {a.monitoringPriority && (
                      <p className="text-xs text-slate-600">
                        <strong>Monitoring Priority:</strong> {a.monitoringPriority}
                      </p>
                    )}
                  </div>

                  <div className="space-y-3">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      2. Key Intelligence Findings
                    </h3>
                    <div className="grid gap-4 md:grid-cols-3 text-xs">
                      <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 space-y-1">
                        <p className="text-slate-500">Weather Risk</p>
                        <p className="text-base font-bold text-[#0b1d33]">
                          {a.weatherAssessmentDetail?.weatherRisk ?? "LOW"}
                        </p>
                        <p className="text-slate-600">{a.weatherRiskAssessment}</p>
                      </div>
                      <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 space-y-1">
                        <p className="text-slate-500">
                          Traffic Trend ({a.trafficAssessmentDetail?.trend ?? "UNCERTAIN"})
                        </p>
                        <p className="text-base font-bold uppercase text-[#0b1d33]">
                          {a.riskSeverity}
                        </p>
                        <p className="text-slate-600">{a.trafficBehaviourAnalysis}</p>
                      </div>
                      <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 space-y-1">
                        <p className="text-slate-500">Cross-Camera Analysis</p>
                        <p className="text-slate-600 leading-relaxed">
                          {a.crossCameraAnalysis || a.crossCameraCorrelation}
                        </p>
                      </div>
                    </div>
                  </div>

                  {a.recommendedImmediateMeasures.length > 0 && (
                    <div className="space-y-2">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        3. Recommended Authority Actions
                      </h3>
                      <div className="grid gap-2 md:grid-cols-2 text-xs">
                        {a.recommendedImmediateMeasures.map((rec) => (
                          <div
                            key={rec.id}
                            className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-[#0b1d33]">{rec.action}</span>
                              <span className="rounded bg-white border border-slate-200 px-1.5 py-0.5 text-[10px] font-semibold uppercase">
                                {rec.priority}
                              </span>
                            </div>
                            <p className="text-slate-500">
                              {rec.affectedLocation ? `${rec.affectedLocation} · ` : ""}
                              {rec.targetAudience}
                            </p>
                            <p className="text-slate-600">{rec.supportingEvidence}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <details className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
                    <summary className="cursor-pointer font-semibold text-[#0b1d33]">
                      4. Evidence &amp; Data Reliability
                    </summary>
                    <div className="mt-2 space-y-1">
                      {(a.dataQualityNotes ?? a.limitations ?? []).map((n, i) => (
                        <p key={i}>• {n}</p>
                      ))}
                    </div>
                  </details>

                  <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
                    <span className="text-slate-500">
                      {a.affectedSegment ? `Affected: ${a.affectedSegment}` : ""}{" "}
                      {a.urgency ? `· Urgency: ${a.urgency}` : ""}
                    </span>
                    <Link
                      href="/dashboard/recommendations"
                      className="font-medium text-[#2457d6] hover:underline"
                    >
                      Review &amp; Approve Actions →
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
}

export default function RiskPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-slate-500">Loading assessments...</div>}>
      <RiskPageContent />
    </Suspense>
  );
}
