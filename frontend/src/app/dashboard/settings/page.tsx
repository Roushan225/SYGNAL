import { redirect } from "next/navigation";
import { Suspense } from "react";
import AccessDenied from "@/components/ahead/AccessDenied";
import AppShell from "@/components/ahead/AppShell";
import { getDefaultRouteForRole, getServerSession } from "@/lib/ahead/auth";
import { checkDatabaseHealth } from "@/lib/ahead/db";
import { checkS3Health } from "@/lib/ahead/s3";
import { canAccessControlRoom, getScopedDataForSession } from "@/lib/ahead/scope";

async function SettingsContent() {
  const session = await getServerSession();
  if (!session) redirect("/login");
  if (!canAccessControlRoom(session.role)) {
    return (
      <AccessDenied
        title="Settings Restricted"
        message="System settings are restricted to highway administrators and zone operators."
        authorizedHref={getDefaultRouteForRole(session.role, session.scope.zoneIds)}
        authorizedLabel="Return to your workspace"
      />
    );
  }

  const { zones } = await getScopedDataForSession(session);
  const [rdsHealth, s3Health] = await Promise.all([
    checkDatabaseHealth(),
    checkS3Health(),
  ]);

  const integrations = [
    {
      name: "Amazon RDS PostgreSQL",
      status: rdsHealth.connected
        ? "Connected"
        : rdsHealth.configured
        ? "Connection Error"
        : "Not Configured",
      ok: rdsHealth.connected,
      detail: rdsHealth.connected
        ? "Persistent operational records stored in Amazon RDS PostgreSQL."
        : rdsHealth.error || "Set DATABASE_URL in frontend/.env.local.",
    },
    {
      name: "Amazon S3 Video Storage",
      status: s3Health.connected
        ? "Connected"
        : s3Health.configured
        ? "Connection Error"
        : "Not Configured",
      ok: s3Health.connected,
      detail: s3Health.connected
        ? `Storing uploaded camera clips in bucket: ${s3Health.bucket}`
        : s3Health.error || "Set AWS_REGION, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, and AWS_S3_BUCKET.",
    },
    {
      name: "Mappls Web Maps SDK v3.0",
      status: process.env.NEXT_PUBLIC_MAPPLS_API_KEY?.trim() ? "Configured" : "Not Set",
      ok: Boolean(process.env.NEXT_PUBLIC_MAPPLS_API_KEY?.trim()),
      detail: "Browser map rendering & Indian road visualization",
    },
    {
      name: "OpenWeather Current + Forecast API",
      status: process.env.OPENWEATHER_API_KEY?.trim() ? "Configured" : "Not Set",
      ok: Boolean(process.env.OPENWEATHER_API_KEY?.trim()),
      detail: `Server-side zone weather (TTL ${process.env.AHEAD_WEATHER_TTL_SEC || "300"}s)`,
    },
    {
      name: "Groq Reasoning Engine",
      status: process.env.GROQ_API_KEY?.trim() ? "Configured" : "Not Set",
      ok: Boolean(process.env.GROQ_API_KEY?.trim()),
      detail: `Model: ${process.env.GROQ_MODEL || "openai/gpt-oss-120b"}`,
    },
    {
      name: "Camera Speed Calibration",
      status: "Uncalibrated",
      ok: false,
      detail: "Relative movement trends reported; no fabricated km/h",
    },
  ];

  return (
    <AppShell session={session} zones={zones} activePath="/dashboard/settings">
      <div className="space-y-5">
        <h1 className="text-2xl font-semibold text-[#0b1d33]">
          System Settings &amp; AWS Integration Status
        </h1>
        <div className="grid gap-4 md:grid-cols-2">
          {integrations.map((item) => (
            <div
              key={item.name}
              className="rounded-xl border border-slate-200 bg-white p-5 flex items-start justify-between gap-4"
            >
              <div>
                <h2 className="text-sm font-semibold text-[#0b1d33]">{item.name}</h2>
                <p className="mt-1 text-xs text-slate-600">{item.detail}</p>
              </div>
              <span
                className={`rounded px-2.5 py-0.5 text-xs font-semibold shrink-0 ${
                  item.ok
                    ? "bg-emerald-50 text-emerald-800"
                    : "bg-amber-50 text-amber-800"
                }`}
              >
                {item.status}
              </span>
            </div>
          ))}
        </div>
      </div>
    </AppShell>
  );
}

export default function SettingsPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-slate-500">Loading settings...</div>}>
      <SettingsContent />
    </Suspense>
  );
}
