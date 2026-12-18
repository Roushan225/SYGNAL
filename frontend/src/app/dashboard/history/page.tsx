import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import AccessDenied from "@/components/ahead/AccessDenied";
import AppShell from "@/components/ahead/AppShell";
import { getDefaultRouteForRole, getServerSession } from "@/lib/ahead/auth";
import { formatIstTimestamp } from "@/lib/ahead/format";
import { listAuditFromStore, listCorridorsFromStore } from "@/lib/ahead/repository";
import { canAccessControlRoom, getScopedDataForSession } from "@/lib/ahead/scope";

async function HistoryContent() {
  const session = await getServerSession();
  if (!session) redirect("/login");
  if (!canAccessControlRoom(session.role)) {
    return (
      <AccessDenied
        title="Audit History Restricted"
        message="History and audit logs are restricted to highway administrators and zone operators."
        authorizedHref={getDefaultRouteForRole(session.role, session.scope.zoneIds)}
        authorizedLabel="Return to your workspace"
      />
    );
  }
  const { zones, highway } = await getScopedDataForSession(session);
  const zoneNameById = new Map(zones.map((z) => [z.id, z.name]));
  const allowedZoneIds = new Set(zones.map((z) => z.id));
  const [allSessions, allAudit] = await Promise.all([
    listCorridorsFromStore(),
    listAuditFromStore(),
  ]);

  const scopedSessions = allSessions.filter(
    (s) => session.role === "highway_admin" || allowedZoneIds.has(s.zoneId)
  );
  const scopedAudit = allAudit.filter(
    (e) => session.role === "highway_admin" || allowedZoneIds.has(e.zoneId)
  );

  return (
    <AppShell session={session} zones={zones} activePath="/dashboard/history">
      <div className="space-y-6">
        <h1 className="text-2xl font-semibold text-[#0b1d33]">History &amp; Audit Log</h1>

        <section className="space-y-3">
          <h2 className="text-base font-semibold text-[#0b1d33]">
            Corridor Analysis Sessions
          </h2>
          {scopedSessions.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-600">
              No corridor analysis sessions recorded yet.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Session</th>
                    <th className="px-4 py-3">Zone</th>
                    <th className="px-4 py-3">Cameras (3)</th>
                    <th className="px-4 py-3">Severity</th>
                    <th className="px-4 py-3">Created (IST)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {scopedSessions.map((s) => (
                    <tr key={s.sessionId}>
                      <td className="px-4 py-3 font-medium text-[#0b1d33]">
                        <Link
                          href="/dashboard/risk"
                          className="text-[#2457d6] hover:underline"
                        >
                          {s.title}
                        </Link>
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {zoneNameById.get(s.zoneId) ?? s.zoneId} · {highway.code}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-600">
                        {s.cameras.map((c) => c.cameraId).join(" → ")}
                      </td>
                      <td className="px-4 py-3 uppercase font-semibold text-[#0b1d33]">
                        {s.groqAssessment?.riskSeverity ?? s.status}
                      </td>
                      <td className="px-4 py-3 text-slate-500">
                        {formatIstTimestamp(s.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="space-y-3">
          <h2 className="text-base font-semibold text-[#0b1d33]">
            Operator &amp; System Audit Trail
          </h2>
          {scopedAudit.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-600">
              No audit events recorded yet.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Time (IST)</th>
                    <th className="px-4 py-3">Zone / Highway</th>
                    <th className="px-4 py-3">Actor</th>
                    <th className="px-4 py-3">Action</th>
                    <th className="px-4 py-3">Source</th>
                    <th className="px-4 py-3">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {scopedAudit.map((ev) => (
                    <tr key={ev.id}>
                      <td className="px-4 py-3 text-slate-500 whitespace-nowrap">
                        {formatIstTimestamp(ev.timestamp)}
                      </td>
                      <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                        {zoneNameById.get(ev.zoneId) ?? ev.zoneId} · {highway.code}
                      </td>
                      <td className="px-4 py-3 font-medium text-[#0b1d33]">{ev.actor}</td>
                      <td className="px-4 py-3 text-[#0b1d33]">{ev.action}</td>
                      <td className="px-4 py-3">
                        <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                          {ev.dataSource}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-600">{ev.details}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}

export default function HistoryPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-slate-500">Loading history...</div>}>
      <HistoryContent />
    </Suspense>
  );
}
