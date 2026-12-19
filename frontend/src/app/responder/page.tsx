import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import AccessDenied from "@/components/ahead/AccessDenied";
import SignOutButton from "@/components/ahead/SignOutButton";
import { getDefaultRouteForRole, getServerSession } from "@/lib/ahead/auth";
import { formatIstTimestamp } from "@/lib/ahead/format";
import { canAccessResponderSurface, getScopedResponderTasks } from "@/lib/ahead/scope";

async function ResponderContent() {
  const session = await getServerSession();
  if (!session) {
    redirect("/login");
  }

  if (!canAccessResponderSurface(session.role)) {
    return (
      <AccessDenied
        title="Responder View Restricted"
        message={`Your account (${session.role.replace("_", " ")}) cannot access the Field Responder dispatch view.`}
        authorizedHref={getDefaultRouteForRole(session.role, session.scope.zoneIds)}
        authorizedLabel="Return to your authorized workspace"
      />
    );
  }

  const tasks = getScopedResponderTasks(session);

  return (
    <div className="min-h-screen bg-[#f7f6f2] text-[#0b1d33] flex flex-col">
      <div className="bg-[#0b1d33] text-white text-xs px-4 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="rounded bg-[#2457d6] px-2 py-0.5 font-semibold uppercase text-[11px]">
            Simulated Demo
          </span>
          <span className="text-slate-200">
            Field Responder View · Does not replace 1033 / 108 emergency dispatch.
          </span>
        </div>
        <div className="flex items-center gap-4">
          {session.role === "highway_admin" && (
            <Link href="/dashboard" className="text-slate-200 underline hover:text-white">
              Control Room
            </Link>
          )}
          <Link href="/" className="text-slate-200 underline hover:text-white">
            Landing Page
          </Link>
        </div>
      </div>

      <header className="border-b border-slate-200 bg-white px-6 py-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-[#0b1d33]">Field Responder Tasks</h1>
          <p className="text-xs text-slate-500">
            Signed in as {session.name} ({session.scope.responderUnitId ?? "Admin preview"})
          </p>
        </div>
        <SignOutButton />
      </header>

      <main className="flex-1 p-6 max-w-4xl w-full mx-auto space-y-4">
        {tasks.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
            No simulated tasks currently assigned.
          </div>
        ) : (
          tasks.map((task) => (
            <article
              key={task.id}
              className="rounded-xl border border-slate-200 bg-white p-6 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="rounded bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-xs font-semibold uppercase text-amber-800">
                  {task.priority} priority · {task.status}
                </span>
                <span className="text-xs text-slate-500">
                  Assigned: {formatIstTimestamp(task.assignedAt)}
                </span>
              </div>
              <h2 className="text-lg font-semibold text-[#0b1d33]">{task.title}</h2>
              <p className="text-sm text-slate-600">
                <strong>Location:</strong> {task.segmentName}
              </p>
              <p className="text-sm text-slate-600">{task.notes}</p>
              <div className="pt-2 border-t border-slate-100 text-xs text-slate-500">
                Status progression (Assigned → Accepted → En Route → Arrived → Resolved) will be interactive in Phase 6.
              </div>
            </article>
          ))
        )}
      </main>
    </div>
  );
}

export default function ResponderPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#f7f6f2] p-8 text-sm text-slate-600">
          Loading responder tasks...
        </div>
      }
    >
      <ResponderContent />
    </Suspense>
  );
}
