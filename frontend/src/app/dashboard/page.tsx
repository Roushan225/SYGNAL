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
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-[#15120f]/10 pb-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-widest text-[#e10600]">
              {organization.name} · {highway.code}
            </p>
            <h1 className="mt-1 text-2xl md:text-3xl font-bold tracking-tight text-[#15120f]">
              Highway Control Room Overview
            </h1>
          </div>
          <Link
            href="/dashboard/corridor"
            className="rounded-full bg-[#15120f] px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-[#e10600]"
          >
            Open Corridor Monitoring →
          </Link>
        </header>

        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-[#15120f]/15 bg-white p-5 shadow-[0_6px_20px_rgba(21,18,15,0.04)]">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-[#6b645c]">Completed Assessments</p>
              <span className="rounded-full bg-[#15120f] px-2 py-0.5 text-[9px] font-bold uppercase text-white">
                Actual API
              </span>
            </div>
            <p className="mt-2 text-3xl font-bold tracking-tight text-[#15120f]">
              {completedAssessments.length}
            </p>
            <Link href="/dashboard/risk" className="text-xs font-semibold text-[#e10600] hover:underline">
              View Risk Assessments →
            </Link>
          </div>

          <div className="rounded-2xl border border-[#15120f]/15 bg-white p-5 shadow-[0_6px_20px_rgba(21,18,15,0.04)]">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-[#6b645c]">Zone Weather</p>
              <span className="rounded-full bg-[#15120f] px-2 py-0.5 text-[9px] font-bold uppercase text-white">
                Actual API
              </span>
            </div>
            <p className="mt-2 text-3xl font-bold tracking-tight text-[#15120f]">
              {primaryWeather?.status === "ok"
                ? `${primaryWeather.temperatureC ?? "—"}°C`
                : primaryWeather?.status ?? "Unavailable"}
            </p>
            <Link href="/dashboard/weather" className="text-xs font-semibold text-[#e10600] hover:underline">
              Weather Intelligence →
            </Link>
          </div>

          <div className="rounded-2xl border border-[#15120f]/15 bg-white p-5 shadow-[0_6px_20px_rgba(21,18,15,0.04)]">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-[#6b645c]">Corridor Zones</p>
              <span className="rounded-full border border-[#15120f]/20 bg-[#f7f5f1] px-2 py-0.5 text-[9px] font-bold uppercase text-[#15120f]">
                Topology
              </span>
            </div>
            <p className="mt-2 text-3xl font-bold tracking-tight text-[#15120f]">{zones.length}</p>
            <p className="text-xs text-[#6b645c]">{cameras.length} mapped cameras</p>
          </div>

          <div className="rounded-2xl border border-[#e10600]/30 bg-[#fff6f5] p-5 shadow-[0_6px_20px_rgba(225,6,0,0.05)]">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-[#a30500]">Recorded Incidents</p>
              <span className="rounded-full bg-[#e10600] px-2 py-0.5 text-[9px] font-bold uppercase text-white">
                Active Log
              </span>
            </div>
            <p className="mt-2 text-3xl font-bold tracking-tight text-[#e10600]">{alerts.length}</p>
            <Link href="/dashboard/incidents" className="text-xs font-semibold text-[#15120f] hover:text-[#e10600]">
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
              className="rounded-2xl border border-[#15120f]/15 bg-white p-5 transition hover:border-[#e10600] shadow-[0_6px_20px_rgba(21,18,15,0.03)]"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-[#15120f]">{zone.name}</h2>
                <span className="text-xs font-bold text-[#e10600]">Inspect →</span>
              </div>
              <p className="mt-1 text-xs font-mono text-[#6b645c]">{zone.corridorRange}</p>
              <p className="mt-2 text-xs text-[#3a342e] leading-relaxed">{zone.description}</p>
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
