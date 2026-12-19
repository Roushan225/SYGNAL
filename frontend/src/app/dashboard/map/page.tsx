import { redirect } from "next/navigation";
import { Suspense } from "react";
import AccessDenied from "@/components/ahead/AccessDenied";
import AppShell from "@/components/ahead/AppShell";
import HighwayMapClient from "@/components/ahead/HighwayMapClient";
import { getDefaultRouteForRole, getServerSession } from "@/lib/ahead/auth";
import { canAccessControlRoom, getScopedDataForSession } from "@/lib/ahead/scope";

async function MapPageContent({
  searchParams,
}: {
  searchParams: Promise<{ zoneId?: string }>;
}) {
  const session = await getServerSession();
  if (!session) redirect("/login");
  if (!canAccessControlRoom(session.role)) {
    return (
      <AccessDenied
        title="Highway Map Restricted"
        message="This map view is restricted to highway administrators and zone operators."
        authorizedHref={getDefaultRouteForRole(session.role, session.scope.zoneIds)}
        authorizedLabel="Return to your workspace"
      />
    );
  }
  const { zones, segments, cameras, alerts } = await getScopedDataForSession(session);
  const sp = await searchParams;

  return (
    <AppShell session={session} zones={zones} activePath="/dashboard/map">
      <HighwayMapClient
        zones={zones}
        segments={segments}
        cameras={cameras}
        alerts={alerts}
        initialZoneId={sp.zoneId}
      />
    </AppShell>
  );
}

export default function MapPage({
  searchParams,
}: {
  searchParams: Promise<{ zoneId?: string }>;
}) {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-slate-500">Loading map...</div>}>
      <MapPageContent searchParams={searchParams} />
    </Suspense>
  );
}
