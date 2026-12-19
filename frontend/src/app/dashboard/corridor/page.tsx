import { redirect } from "next/navigation";
import { Suspense } from "react";
import AccessDenied from "@/components/ahead/AccessDenied";
import AppShell from "@/components/ahead/AppShell";
import CorridorWorkspace from "@/components/ahead/CorridorWorkspace";
import { getDefaultRouteForRole, getServerSession } from "@/lib/ahead/auth";
import { canAccessControlRoom, getScopedDataForSession } from "@/lib/ahead/scope";

async function CorridorPageContent({
  searchParams,
}: {
  searchParams: Promise<{ zoneId?: string }>;
}) {
  const session = await getServerSession();
  if (!session) {
    redirect("/login");
  }

  if (!canAccessControlRoom(session.role)) {
    return (
      <AccessDenied
        title="Corridor Monitoring Restricted"
        message="Corridor Monitoring & Analysis is restricted to highway administrators and zone operators."
        authorizedHref={getDefaultRouteForRole(session.role, session.scope.zoneIds)}
        authorizedLabel="Return to your authorized workspace"
      />
    );
  }

  const { zones, cameras } = await getScopedDataForSession(session);
  const sp = await searchParams;
  const initialZoneId =
    sp.zoneId && zones.some((z) => z.id === sp.zoneId)
      ? sp.zoneId
      : zones[0]?.id ?? "zone-a";

  return (
    <AppShell session={session} zones={zones} activePath="/dashboard/corridor">
      <CorridorWorkspace
        allowedZones={zones}
        allowedCameras={cameras}
        initialZoneId={initialZoneId}
      />
    </AppShell>
  );
}

export default function CorridorPage({
  searchParams,
}: {
  searchParams: Promise<{ zoneId?: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#f4f6f9] p-8 text-sm text-slate-600">
          Loading Corridor Monitoring &amp; Analysis...
        </div>
      }
    >
      <CorridorPageContent searchParams={searchParams} />
    </Suspense>
  );
}
