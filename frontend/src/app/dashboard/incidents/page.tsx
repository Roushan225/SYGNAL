import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import AccessDenied from "@/components/ahead/AccessDenied";
import ControlShell from "@/components/ahead/ControlShell";
import { getDefaultRouteForRole, getServerSession } from "@/lib/ahead/auth";
import { formatIstTimestamp } from "@/lib/ahead/format";
import { listCorridorsFromStore } from "@/lib/ahead/repository";
import type { OperationalAlert } from "@/lib/ahead/types";
import { canAccessControlRoom, getScopedDataForSession } from "@/lib/ahead/scope";

const RECENT = 3;
const STATUS = {
  patrol_sent: { text: "Patrol sent", look: "cr-sent" },
  cleared: { text: "Cleared", look: "cr-done" },
} as Record<string, { text: string; look: string } | undefined>;

function IncidentRow({ alert }: { alert: OperationalAlert }) {
  const status = STATUS[alert.status] ?? { text: "Needs action", look: "cr-open" };
  return (
    <li id={alert.id} className="cr-row">
      <div>
        <p>{alert.title.replace("Sudden stop detected at ", "")}</p>
        <p>{alert.summary}</p>
        <p>{formatIstTimestamp(alert.reportedAt)}{alert.isSimulated && ", simulated"}</p>
      </div>
      <span className={`cr-st ${status.look}`}>{status.text}</span>
    </li>
  );
}

async function IncidentsContent() {
  const session = await getServerSession();
  if (!session) redirect("/login");
  if (!canAccessControlRoom(session.role)) {
    return (
      <AccessDenied
        title="Incident Queue Restricted"
        message="Incident queue is restricted to highway administrators and zone operators."
        authorizedHref={getDefaultRouteForRole(session.role, session.scope.zoneIds)}
        authorizedLabel="Return to your workspace"
      />
    );
  }
  const { zones, alerts } = await getScopedDataForSession(session);
  const allowedZoneIds = new Set(zones.map((z) => z.id));
  const allSessions = await listCorridorsFromStore();
  const realHazards = allSessions
    .filter(
      (s) =>
        s.groqAssessment &&
        (session.role === "highway_admin" || allowedZoneIds.has(s.zoneId))
    )
    .flatMap((s) =>
      (s.groqAssessment?.potentialDevelopingHazards ?? []).map((h, i) => ({
        id: `${s.sessionId}-haz-${i}`,
        zoneId: s.zoneId,
        hazard: h.hazard,
        evidence: h.supportingEvidence,
        confidence: h.confidence,
        generatedAt: s.groqAssessment!.generatedAt,
      }))
    );

  return (
    <ControlShell session={session} activePath="/dashboard/incidents">
      <main className="cr-page">
        <h1>Incidents</h1>
        <section>
          <h2>Latest accidents</h2>
          <ul>
            {alerts.length === 0 && <li className="cr-row">None recorded.</li>}
            {alerts.slice(0, RECENT).map((alert) => <IncidentRow key={alert.id} alert={alert} />)}
          </ul>
          {alerts.length > RECENT && (
            <details>
              <summary>Earlier ({alerts.length - RECENT})</summary>
              <ul>{alerts.slice(RECENT).map((alert) => <IncidentRow key={alert.id} alert={alert} />)}</ul>
            </details>
          )}
        </section>

        <section>
          <h2>Hazards found in camera video</h2>
          <ul>
            {realHazards.length === 0 && <li className="cr-row">No hazards found in uploaded video yet.</li>}
            {realHazards.map((item) => (
              <li key={item.id} className="cr-row">
                <div>
                  <p>{item.hazard}</p>
                  <p>{item.evidence}</p>
                  <p>{formatIstTimestamp(item.generatedAt)}, {item.confidence} confidence</p>
                </div>
                <Link href="/dashboard/risk" className="cr-st">View</Link>
              </li>
            ))}
          </ul>
        </section>
      </main>
    </ControlShell>
  );
}

export default function IncidentsPage() {
  return (
    <Suspense fallback={<div style={{ minHeight: "100vh", background: "#080a0f" }} />}>
      <IncidentsContent />
    </Suspense>
  );
}
