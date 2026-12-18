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
    <div className="min-h-screen bg-[#f7f6f2] text-[#0b1d33] flex items-center justify-center p-6">
      <div className="max-w-lg w-full rounded-xl border border-slate-200 bg-white p-8 shadow-sm">
        <div className="inline-flex items-center gap-2 rounded-full bg-amber-50 border border-amber-200 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-amber-800">
          403 · Scope Restricted
        </div>
        <h1 className="mt-4 text-2xl font-semibold tracking-tight text-[#0b1d33]">
          {title}
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">{message}</p>
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <Link
            href={authorizedHref}
            className="inline-flex items-center justify-center rounded-md bg-[#2457d6] px-4 py-2 text-sm font-medium text-white transition hover:bg-[#1b44ab]"
          >
            {authorizedLabel}
          </Link>
          <Link
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-[#0b1d33] transition hover:bg-slate-50"
          >
            Landing page
          </Link>
          <SignOutButton />
        </div>
      </div>
    </div>
  );
}
