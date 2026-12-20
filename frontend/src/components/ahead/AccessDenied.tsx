import Link from "next/link";
import SignOutButton from "@/components/ahead/SignOutButton";

interface AccessDeniedProps {
  title?: string;
  message: string;
  authorizedHref: string;
  authorizedLabel: string;
}

export default function AccessDenied({
  title = "Access Denied",
  message,
  authorizedHref,
  authorizedLabel,
}: AccessDeniedProps) {
  return (
    <div className="relative min-h-screen bg-[#080a0d] text-[#f8f9fb] flex flex-col overflow-hidden">
      {/* Subtle night-highway red aura */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_55%_40%_at_50%_18%,rgba(239,18,0,0.14),transparent_70%),radial-gradient(ellipse_40%_30%_at_85%_85%,rgba(242,196,131,0.06),transparent_70%)]"
      />

      {/* Minimal top strip matching SYGNAL Road & Weather */}
      <header className="relative z-10 border-b border-[#ef1200]/20 bg-[#090b0f]/95 px-6 py-4 flex items-center justify-between">
        <Link href="/" className="inline-flex items-center gap-2.5 text-lg font-bold tracking-wide text-white">
          <span className="h-2.5 w-2.5 rounded-full bg-[#ef1200]" aria-hidden="true" />
          <span>SYGNAL</span>
        </Link>
        <Link
          href="/driver"
          className="rounded-full border border-white/15 bg-[#13161c] px-4 py-1.5 text-xs font-semibold text-[#eef0f5] transition hover:border-[#f2c483]/60 hover:text-[#f2c483]"
        >
          Driver View
        </Link>
      </header>

      <main className="relative z-10 flex-1 flex items-center justify-center p-6">
        <div className="max-w-lg w-full rounded-2xl border border-[#ef1200]/30 border-t-2 border-t-[#ef1200] bg-gradient-to-br from-[#2a080a]/75 via-[#0e1116] to-[#0a0c10] p-8 shadow-[0_24px_60px_rgba(0,0,0,0.6)]">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#f2c483]/45 bg-[#f2c483]/12 px-3.5 py-1 text-[11px] font-bold uppercase tracking-widest text-[#f2c483]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#ef1200]" />
            403 · Scope Restricted
          </div>

          <h1 className="mt-4 text-2xl sm:text-3xl font-bold tracking-tight text-white">
            {title}
          </h1>
          <p className="mt-2.5 text-sm leading-relaxed text-[#c8cdd6]">{message}</p>

          <div className="mt-7 flex flex-wrap items-center gap-2.5">
            <Link
              href={authorizedHref}
              className="inline-flex items-center justify-center rounded-full bg-[#ef1200] px-5 py-2.5 text-xs font-bold tracking-wide text-white shadow-[0_8px_24px_rgba(239,18,0,0.38)] transition hover:bg-[#ff2b1a]"
            >
              {authorizedLabel}
            </Link>
            <Link
              href="/"
              className="inline-flex items-center justify-center rounded-full border border-white/20 bg-[#15181e] px-4 py-2.5 text-xs font-semibold text-[#f4f5f8] transition hover:border-[#f2c483]/70 hover:text-[#f2c483]"
            >
              Landing page
            </Link>
            <SignOutButton className="!rounded-full !border-white/20 !bg-[#15181e] !px-4 !py-2.5 !text-xs !font-semibold !text-[#f4f5f8] hover:!border-[#ef1200]/70 hover:!bg-[#240c0e] hover:!text-[#ffd1cc]" />
          </div>
        </div>
      </main>
    </div>
  );
}
