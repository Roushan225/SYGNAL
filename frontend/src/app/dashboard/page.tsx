import { redirect } from "next/navigation";
import { Suspense } from "react";
import AccessDenied from "@/components/ahead/AccessDenied";
import ControlRoom from "@/components/ahead/ControlRoom";
import ControlShell from "@/components/ahead/ControlShell";
import { getDefaultRouteForRole, getServerSession } from "@/lib/ahead/auth";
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

  const { highway, zones, alerts } = await getScopedDataForSession(session);
  const weather = await getZoneWeather(zones[0]?.id ?? "zone-b").catch(() => null);

  return (
    <ControlShell session={session} activePath="/dashboard" popupDelay={3500}>
      <ControlRoom
        highway={highway.code}
        recent={alerts.filter((a) => a.id.startsWith("acc-")).slice(0, 3)}
        weather={weather?.status === "ok" ? { temperatureC: weather.temperatureC, visibilityMeters: weather.visibilityMeters, description: weather.weatherDescription } : null}
      />
    </ControlShell>
  );
}

export default function DashboardPage() {
  return (
    <Suspense fallback={<div style={{ minHeight: "100vh", background: "#080a0f" }} />}>
      <DashboardContent />
    </Suspense>
  );
}
