import { redirect } from "next/navigation";
import { Suspense } from "react";
import AccessDenied from "@/components/ahead/AccessDenied";
import AppShell from "@/components/ahead/AppShell";
import AccidentDemo from "@/components/ahead/AccidentDemo";
import { getDefaultRouteForRole, getServerSession } from "@/lib/ahead/auth";
import { canAccessControlRoom, getScopedDataForSession } from "@/lib/ahead/scope";

async function AccidentPageContent() {
  const session = await getServerSession();
  if (!session) redirect("/login");
  if (!canAccessControlRoom(session.role)) {
    return (
      <AccessDenied
        title="Accident Watch Restricted"
        message="Accident watch is restricted to highway admins and zone operators."
        authorizedHref={getDefaultRouteForRole(session.role, session.scope.zoneIds)}
        authorizedLabel="Return to your workspace"
      />
    );
  }
  const { zones } = await getScopedDataForSession(session);
  return (
    <AppShell session={session} zones={zones} activePath="/dashboard/accident">
      <div className="space-y-5">
        <header className="border-b border-[#15120f]/10 pb-4">
          <p className="text-[11px] font-bold uppercase tracking-widest text-[#e10600]">
            SYGNAL Control Room
          </p>
          <h1 className="mt-1 text-2xl md:text-3xl font-bold tracking-tight text-[#15120f]">
            Accident Watch
          </h1>
          <p className="mt-1 text-xs text-[#6b645c]">
            A sudden stop is detected from vehicle speeds. The authority and the drivers are warned with no
            operator step.
          </p>
        </header>
        <AccidentDemo />
      </div>
    </AppShell>
  );
}

export default function AccidentPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-slate-500">Loading...</div>}>
      <AccidentPageContent />
    </Suspense>
  );
}
