import Link from "next/link";
import SignOutButton from "@/components/ahead/SignOutButton";
import type { SessionPayload, Zone } from "@/lib/ahead/types";

interface AppShellProps {
  session: SessionPayload;
  zones: Zone[];
  activePath: string;
  children: React.ReactNode;
}

function NavIcon({ kind }: { kind: string }) {
  const cls = "h-4 w-4 shrink-0";
  switch (kind) {
    case "dashboard":
      return (
        <svg className={cls} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6">
          <rect x="3" y="3" width="6" height="6" rx="1" />
          <rect x="11" y="3" width="6" height="6" rx="1" />
          <rect x="3" y="11" width="6" height="6" rx="1" />
          <rect x="11" y="11" width="6" height="6" rx="1" />
        </svg>
      );
    case "map":
      return (
        <svg className={cls} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6">
          <path d="M3 5l5-2 4 2 5-2v12l-5 2-4-2-5 2V5z" />
        </svg>
      );
    case "zones":
      return (
        <svg className={cls} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6">
          <path d="M10 2l7 4v8l-7 4-7-4V6l7-4z" />
        </svg>
      );
    case "cameras":
      return (
        <svg className={cls} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6">
          <rect x="2" y="5" width="11" height="10" rx="2" />
          <path d="M13 8l5-2v8l-5-2V8z" />
        </svg>
      );
    case "incidents":
      return (
        <svg className={cls} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6">
          <path d="M10 3L2 17h16L10 3z" />
          <path d="M10 8v4M10 14.5h.01" />
        </svg>
      );
    case "risk":
      return (
        <svg className={cls} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6">
          <path d="M3 14l4-4 3 3 7-7" />
        </svg>
      );
    case "warnings":
      return (
        <svg className={cls} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6">
          <path d="M10 3a5 5 0 00-5 5v3l-2 2h14l-2-2V8a5 5 0 00-5-5z" />
        </svg>
      );
    case "response":
      return (
        <svg className={cls} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6">
          <circle cx="10" cy="10" r="7" />
          <path d="M10 6v4l3 2" />
        </svg>
      );
    case "recommendations":
      return (
        <svg className={cls} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6">
          <path d="M5 10l3 3 7-7" />
        </svg>
      );
    case "history":
      return (
        <svg className={cls} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6">
          <path d="M4 5h12M4 10h12M4 15h8" />
        </svg>
      );
    default:
      return (
        <svg className={cls} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6">
          <circle cx="10" cy="10" r="3" />
          <path d="M10 2v2M10 16v2M2 10h2M16 10h2" />
        </svg>
      );
  }
}

export default function AppShell({
  session,
  zones,
  activePath,
  children,
}: AppShellProps) {
  const isAdmin = session.role === "highway_admin";
  const primaryZoneHref = `/dashboard/zones/${zones[0]?.id ?? "zone-a"}`;

  const sections = [
    {
      title: "OVERVIEW",
      items: [
        ...(isAdmin
          ? [{ label: "Operations Dashboard", href: "/dashboard", icon: "dashboard" }]
          : []),
        { label: "Accident Watch", href: "/dashboard/accident", icon: "warnings" },
        { label: "Live Demo & Trace", href: "/dashboard/demo", icon: "response" },
        { label: "Highway Map", href: "/dashboard/map", icon: "map" },
      ],
    },
    {
      title: "OPERATIONS",
      items: [
        { label: "Corridor Monitoring", href: "/dashboard/corridor", icon: "cameras" },
        { label: "Incident Queue", href: "/dashboard/incidents", icon: "incidents" },
      ],
    },
    {
      title: "INTELLIGENCE",
      items: [
        { label: "Risk Assessment", href: "/dashboard/risk", icon: "risk" },
        { label: "Weather Intelligence", href: "/dashboard/weather", icon: "warnings" },
      ],
    },
    {
      title: "RESPONSE",
      items: [
        { label: "Driver Advisories", href: "/driver", icon: "warnings" },
        {
          label: "Response & Recommendations",
          href: "/dashboard/recommendations",
          icon: "recommendations",
        },
      ],
    },
    {
      title: "SYSTEM",
      items: [
        { label: "History & Audit Log", href: "/dashboard/history", icon: "history" },
        { label: "Settings", href: "/dashboard/settings", icon: "settings" },
      ],
    },
  ];

  return (
    <div className="min-h-screen bg-[#f7f5f1] text-[#15120f] flex flex-col">
      <header className="bg-[#15120f] text-white text-xs px-5 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-2 font-semibold tracking-wide text-[#f7f5f1]">
          <span className="h-2 w-2 rounded-full bg-[#e10600]" aria-hidden="true" />
          SYGNAL / AHEAD · Highway Control Room
        </span>
        <div className="flex items-center gap-4">
          <Link href="/driver" className="text-white/80 hover:text-white font-medium">
            Driver View
          </Link>
          <Link href="/" className="text-white/70 hover:text-white">
            ← Landing Page
          </Link>
        </div>
      </header>

      <div className="flex flex-1 flex-col md:flex-row">
        <aside className="w-full md:w-64 shrink-0 border-b md:border-b-0 md:border-r border-[#15120f]/10 bg-white p-5 flex flex-col justify-between gap-6">
          <div className="space-y-6">
            <div className="pb-4 border-b border-[#15120f]/10">
              <Link
                href={isAdmin ? "/dashboard" : primaryZoneHref}
                className="inline-flex items-center gap-2 text-lg font-bold tracking-wide text-[#15120f]"
              >
                <span className="h-2.5 w-2.5 rounded-full bg-[#e10600]" aria-hidden="true" />
                <span>SYGNAL</span>
                <span className="text-xs font-normal tracking-normal text-[#6b645c]">/ Ops</span>
              </Link>
            </div>

            <nav aria-label="Operations Navigation" className="space-y-5">
              {sections.map((section) => (
                <div key={section.title} className="space-y-1">
                  <p className="px-3 text-[10px] font-bold uppercase tracking-widest text-[#8b8278]">
                    {section.title}
                  </p>
                  {section.items.map((item) => {
                    const active =
                      activePath === item.href ||
                      (item.label === "Zones" && activePath.startsWith("/dashboard/zones/"));
                    return (
                      <Link
                        key={item.label}
                        href={item.href}
                        className={`flex items-center gap-2.5 rounded-full px-3 py-2 text-sm font-medium transition ${
                          active
                            ? "bg-[#e10600] text-white shadow-sm"
                            : "text-[#15120f] hover:bg-[#f7f5f1]"
                        }`}
                      >
                        <NavIcon kind={item.icon} />
                        <span>{item.label}</span>
                      </Link>
                    );
                  })}
                </div>
              ))}
            </nav>
          </div>

          <div className="border-t border-[#15120f]/10 pt-4 space-y-3">
            <div>
              <p className="text-xs font-bold text-[#15120f]">{session.name}</p>
              <p className="text-[11px] text-[#6b645c] capitalize">
                {session.role.replace("_", " ")}
              </p>
            </div>
            <SignOutButton className="w-full" />
          </div>
        </aside>

        <main className="flex-1 p-5 md:p-8 max-w-[1440px] w-full">{children}</main>
      </div>
    </div>
  );
}
