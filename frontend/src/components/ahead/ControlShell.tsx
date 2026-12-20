import Link from "next/link";
import AccidentPopup from "@/components/ahead/AccidentPopup";
import SignOutButton from "@/components/ahead/SignOutButton";
import type { SessionPayload } from "@/lib/ahead/types";
import "./control-room.css";

const MAIN = [
  { label: "Road", href: "/dashboard", adminOnly: true },
  { label: "Incidents", href: "/dashboard/incidents" },
  { label: "Cameras", href: "/dashboard/corridor" },
  { label: "Weather", href: "/dashboard/weather" },
  { label: "Driver map", href: "/driver" },
];
const MORE = [
  { label: "Accident watch", href: "/dashboard/accident" },
  { label: "Live trace", href: "/dashboard/demo" },
  { label: "Risk assessment", href: "/dashboard/risk" },
  { label: "Recommendations", href: "/dashboard/recommendations" },
  { label: "History", href: "/dashboard/history" },
  { label: "Settings", href: "/dashboard/settings" },
  { label: "Home page", href: "/" },
];

/** The dark control room around the screens the demo uses. */
export default function ControlShell({ session, activePath, popupDelay, children }: { session: SessionPayload; activePath: string; popupDelay?: number; children: React.ReactNode }) {
  return (
    <div className="cr">
      <header className="cr-bar">
        <span className="cr-brand"><i aria-hidden="true" />SYGNAL</span>
        <nav aria-label="Control room">
          {MAIN.filter((item) => !item.adminOnly || session.role === "highway_admin").map((item) => (
            <Link key={item.href} href={item.href} aria-current={activePath === item.href ? "page" : undefined}>{item.label}</Link>
          ))}
        </nav>
        <details className="cr-more">
          <summary>More</summary>
          <div className="cr-menu">
            {MORE.map((item) => <Link key={item.href} href={item.href}>{item.label}</Link>)}
            <p>{session.name}</p>
            <SignOutButton />
          </div>
        </details>
      </header>
      {children}
      <AccidentPopup delay={popupDelay} />
    </div>
  );
}
