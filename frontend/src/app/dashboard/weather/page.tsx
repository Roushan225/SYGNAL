import { redirect } from "next/navigation";
import { Suspense } from "react";
import AccessDenied from "@/components/ahead/AccessDenied";
import AppShell from "@/components/ahead/AppShell";
import WeatherIntelligenceClient from "@/components/ahead/WeatherIntelligenceClient";
import { getDefaultRouteForRole, getServerSession } from "@/lib/ahead/auth";
import { canAccessControlRoom, getScopedDataForSession } from "@/lib/ahead/scope";

async function WeatherPageContent({
  searchParams,
}: {
  searchParams: Promise<{ zoneId?: string }>;
}) {
  const session = await getServerSession();
  if (!session) redirect("/login");
  if (!canAccessControlRoom(session.role)) {
    return (
      <AccessDenied
        title="Weather Intelligence Restricted"
        message="Weather intelligence is restricted to highway administrators and zone operators."
        authorizedHref={getDefaultRouteForRole(session.role, session.scope.zoneIds)}
        authorizedLabel="Return to your workspace"
      />
    );
  }

  const { zones } = await getScopedDataForSession(session);
  const sp = await searchParams;
  const initialZoneId =
    sp.zoneId && zones.some((z) => z.id === sp.zoneId)
      ? sp.zoneId
      : zones[0]?.id ?? "zone-a";

  return (
    <AppShell session={session} zones={zones} activePath="/dashboard/weather">
      <WeatherIntelligenceClient zones={zones} initialZoneId={initialZoneId} />
    </AppShell>
  );
}

export default function WeatherPage({
  searchParams,
}: {
  searchParams: Promise<{ zoneId?: string }>;
}) {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-slate-500">Loading weather intelligence...</div>}>
      <WeatherPageContent searchParams={searchParams} />
    </Suspense>
  );
}
