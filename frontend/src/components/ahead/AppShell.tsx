import ControlShell from "@/components/ahead/ControlShell";
import type { SessionPayload, Zone } from "@/lib/ahead/types";
import "./night.css";

interface AppShellProps {
  session: SessionPayload;
  zones: Zone[];
  activePath: string;
  children: React.ReactNode;
}

/** The control room around the working pages, which keep their own layout in the night colours. */
export default function AppShell({ session, activePath, children }: AppShellProps) {
  return (
    <ControlShell session={session} activePath={activePath}>
      <main className="night cr-work">{children}</main>
    </ControlShell>
  );
}
