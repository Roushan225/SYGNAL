import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import AccessDenied from "@/components/ahead/AccessDenied";
import AppShell from "@/components/ahead/AppShell";
import { getDefaultRouteForRole, getServerSession } from "@/lib/ahead/auth";
import { listCorridorsFromStore } from "@/lib/ahead/repository";
import { canAccessControlRoom, getScopedDataForSession } from "@/lib/ahead/scope";

async function RecommendationsContent() {
  const session = await getServerSession();
  if (!session) redirect("/login");
  if (!canAccessControlRoom(session.role)) {
    return (
      <AccessDenied
        title="Recommendations Restricted"
        message="Operator recommendations are restricted to highway administrators and zone operators."
        authorizedHref={getDefaultRouteForRole(session.role, session.scope.zoneIds)}
        authorizedLabel="Return to your workspace"
      />
    );
  }
  const { zones } = await getScopedDataForSession(session);
  const allowedZoneIds = new Set(zones.map((z) => z.id));
  const allSessions = await listCorridorsFromStore();
  const scopedSessions = allSessions.filter(
    (s) =>
      s.groqAssessment &&
      (session.role === "highway_admin" || allowedZoneIds.has(s.zoneId))
  );

  return (
    <AppShell session={session} zones={zones} activePath="/dashboard/recommendations">
      <div className="space-y-5">
        <h1 className="text-xl font-semibold text-[#0b1d33]">
          Advisory Recommendations (Groq)
        </h1>
        {scopedSessions.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
            No Groq corridor assessments generated yet. Run a 3-camera analysis from a Zone workspace or{" "}
            <Link href="/dashboard/corridor" className="text-[#2457d6] underline">
              Risk Assessment
            </Link>
            .
          </div>
        ) : (
          <div className="space-y-4">
            {scopedSessions.map((s) => {
              const allRecs = [
                ...(s.groqAssessment?.recommendedImmediateMeasures ?? []),
                ...(s.groqAssessment?.recommendedPreventiveMeasures ?? []),
                ...(s.groqAssessment?.suggestedAuthorityActions ?? []),
              ];
              return (
                <div
                  key={s.sessionId}
                  className="rounded-xl border border-slate-200 bg-white p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-base font-semibold text-[#0b1d33]">{s.title}</h2>
                    <Link
                      href={`/dashboard/zones/${s.zoneId}`}
                      className="text-xs font-medium text-[#2457d6] hover:underline"
                    >
                      Manage in Zone →
                    </Link>
                  </div>
                  <div className="space-y-2">
                    {allRecs.map((r) => (
                      <div
                        key={r.id}
                        className="rounded border border-slate-200 bg-slate-50 px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2"
                      >
                        <span className="text-[#0b1d33] font-medium">{r.action}</span>
                        <span className="rounded bg-white border border-slate-200 px-2 py-0.5 uppercase font-semibold text-slate-700">
                          {r.priority} · {r.decision}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
}

export default function RecommendationsPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-slate-500">Loading recommendations...</div>}>
      <RecommendationsContent />
    </Suspense>
  );
}
