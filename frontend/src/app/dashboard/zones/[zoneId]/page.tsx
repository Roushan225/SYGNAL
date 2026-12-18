import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import AccessDenied from "@/components/ahead/AccessDenied";
import { DEMO_ZONES } from "@/data/ahead-seed";
import { getDefaultRouteForRole, getServerSession } from "@/lib/ahead/auth";
import { canAccessZone } from "@/lib/ahead/scope";

async function ZoneRedirectContent({
  params,
}: {
  params: Promise<{ zoneId: string }>;
}) {
  const { zoneId } = await params;
  const session = await getServerSession();
  if (!session) redirect("/login");

  const zone = DEMO_ZONES.find((z) => z.id === zoneId);
  if (!zone) notFound();

  if (!canAccessZone(session, zoneId)) {
    return (
      <AccessDenied
        title="Zone Access Restricted"
        message={`Your account (${session.role.replace("_", " ")}) is not authorized to view ${zone.name}.`}
        authorizedHref={getDefaultRouteForRole(session.role, session.scope.zoneIds)}
        authorizedLabel="Return to your authorized workspace"
      />
    );
  }

  redirect(`/dashboard/map?zoneId=${encodeURIComponent(zoneId)}`);
}

export default function ZonePage({
  params,
}: {
  params: Promise<{ zoneId: string }>;
}) {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-slate-500">Opening zone...</div>}>
      <ZoneRedirectContent params={params} />
    </Suspense>
  );
}
