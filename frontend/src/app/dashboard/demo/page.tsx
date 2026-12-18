import { redirect } from "next/navigation";
import { Suspense } from "react";
import AccessDenied from "@/components/ahead/AccessDenied";
import AppShell from "@/components/ahead/AppShell";
import LiveDemoControlRoom from "@/components/ahead/LiveDemoControlRoom";
import { getDefaultRouteForRole, getServerSession } from "@/lib/ahead/auth";
import { canAccessControlRoom, getScopedDataForSession } from "@/lib/ahead/scope";

async function DemoPageContent() {
  const session = await getServerSession();
  if (!session) redirect("/login");
  if (!canAccessControlRoom(session.role)) {
    return (
      <AccessDenied
        title="Simulation Control Room Restricted"
        message="The coordinated simulation control room is restricted to highway admins and zone operators."
        authorizedHref={getDefaultRouteForRole(session.role, session.scope.zoneIds)}
        authorizedLabel="Return to your workspace"
      />
    );
  }
  const { zones } = await getScopedDataForSession(session);
  return (
    <AppShell session={session} zones={zones} activePath="/dashboard/demo">
      <div className="space-y-5">
        <header>
          <h1 className="text-2xl font-semibold tracking-tight text-[#0b1d33]">
            Live Demo &amp; System Trace
          </h1>
          <p className="text-xs text-slate-600">
            Run one coordinated backend simulation across driver navigation, camera observations,
            hazard correlation, route relevance, warnings, and the explanation timeline.
          </p>
        </header>
        <LiveDemoControlRoom />
      </div>
    </AppShell>
  );
}

export default function DemoPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-slate-500">Loading demo control room...</div>}>
      <DemoPageContent />
    </Suspense>
  );
}
