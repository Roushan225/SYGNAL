import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import AccessDenied from "@/components/ahead/AccessDenied";
import AppShell from "@/components/ahead/AppShell";
import HighwayMap from "@/components/ahead/HighwayMap";
import LiveDemoControlRoom from "@/components/ahead/LiveDemoControlRoom";
import { getDefaultRouteForRole, getServerSession } from "@/lib/ahead/auth";
import { listCorridorsFromStore } from "@/lib/ahead/repository";
import { canAccessControlRoom, getScopedDataForSession } from "@/lib/ahead/scope";
import { getZoneWeather } from "@/lib/ahead/weather";

async function DashboardContent() {
  const session = await getServerSession();
  if (!session) redirect("/login");

  if (session.role === "zone_operator") {
    redirect(getDefaultRouteForRole(session.role, session.scope.zoneIds));
  }

  if (!canAccessControlRoom(session.role)) {
    return (
      <AccessDenied
        title="Control Room Access Restricted"
        message={`Your current role (${session.role.replace("_", " ")}) cannot view the Highway Control Room dashboard.`}
        authorizedHref={getDefaultRouteForRole(session.role, session.scope.zoneIds)}
        authorizedLabel="Go to your authorized workspace"
      />
    );
  }

  const { organization, highway, zones, segments, cameras, alerts } =
    await getScopedDataForSession(session);

  const [sessions, primaryWeather] = await Promise.all([
    listCorridorsFromStore(),
    getZoneWeather(zones[0]?.id ?? "zone-b"),
  ]);
  const completedAssessments = sessions.filter((s) => Boolean(s.groqAssessment));

  return (
    <AppShell session={session} zones={zones} activePath="/dashboard">
      <div className="space-y-6">
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              {organization.name} · {highway.code}
            </p>
            <h1 className="mt-0.5 text-2xl font-semibold tracking-tight text-[#0b1d33]">
              Highway Control Room Overview
            </h1>
          </div>
          <Link
            href="/dashboard/corridor"
            className="rounded-md bg-[#2457d6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1b44ab]"
          >
            Open Corridor Monitoring →
          </Link>
        </header>

        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between">
              <p className="text-xs text-slate-500">Completed Assessments</p>
              <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800">
                Actual API
              </span>
            </div>
            <p className="mt-1 text-2xl font-semibold text-[#0b1d33]">
              {completedAssessments.length}
            </p>
            <Link href="/dashboard/risk" className="text-xs text-[#2457d6] hover:underline">
              View Risk Assessments →
            </Link>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between">
              <p className="text-xs text-slate-500">Zone Weather</p>
              <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800">
                Actual API
              </span>
            </div>
            <p className="mt-1 text-2xl font-semibold text-[#0b1d33]">
              {primaryWeather?.status === "ok"
                ? `${primaryWeather.temperatureC ?? "—"}°C`
                : primaryWeather?.status ?? "Unavailable"}
            </p>
            <Link href="/dashboard/weather" className="text-xs text-[#2457d6] hover:underline">
              Weather Intelligence →
            </Link>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between">
              <p className="text-xs text-slate-500">Corridor Zones</p>
              <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-[#2457d6]">
                RDS Topology
              </span>
            </div>
            <p className="mt-1 text-2xl font-semibold text-[#0b1d33]">{zones.length}</p>
            <p className="text-xs text-slate-500">{cameras.length} mapped cameras</p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between">
              <p className="text-xs text-slate-500">Recorded Incidents</p>
              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                RDS Log
              </span>
            </div>
            <p className="mt-1 text-2xl font-semibold text-amber-700">{alerts.length}</p>
            <Link href="/dashboard/incidents" className="text-xs text-[#2457d6] hover:underline">
              Open Incident Queue →
            </Link>
          </div>
        </section>

        <LiveDemoControlRoom />

        <HighwayMap
          zones={zones}
          segments={segments}
          cameras={cameras}
          alerts={alerts}
        />

        <section className="grid gap-4 md:grid-cols-3">
          {zones.map((zone) => (
            <Link
              key={zone.id}
              href={`/dashboard/zones/${zone.id}`}
              className="rounded-xl border border-slate-200 bg-white p-5 transition hover:border-[#2457d6]"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[#0b1d33]">{zone.name}</h2>
                <span className="text-xs font-medium text-[#2457d6]">Inspect →</span>
              </div>
              <p className="mt-1 text-xs font-mono text-slate-500">{zone.corridorRange}</p>
              <p className="mt-2 text-xs text-slate-600">{zone.description}</p>
            </Link>
          ))}
        </section>
      </div>
    </AppShell>
  );
}

export default function DashboardPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-slate-500">Loading dashboard...</div>}>
      <DashboardContent />
    </Suspense>
  );
}
