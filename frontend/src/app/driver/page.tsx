import Link from "next/link";
import { Suspense } from "react";
import { formatIstTimestamp } from "@/lib/ahead/format";
import { getPublishedDriverWarnings } from "@/lib/ahead/repository";

async function DriverWarningsContent() {
  const publishedWarnings = await getPublishedDriverWarnings();

  return (
    <div className="min-h-screen bg-[#061120] text-white flex flex-col">
      <header className="border-b border-slate-800 px-5 py-4 flex items-center justify-between">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-[#6ea0ff]">
            AHEAD Driver View
          </span>
          <h1 className="text-lg font-semibold text-white">NH-XX Corridor Advisories</h1>
        </div>
        <div className="flex items-center gap-3 text-xs">
          <Link
            href="/login"
            className="rounded border border-slate-700 px-3 py-1.5 text-slate-200 hover:bg-slate-800"
          >
            Sign in
          </Link>
          <Link href="/" className="text-slate-300 hover:text-white">
            Landing
          </Link>
        </div>
      </header>

      <main className="flex-1 p-5 max-w-xl w-full mx-auto space-y-5">
        <div className="rounded-xl border border-slate-800 bg-[#0c1c34] p-4 text-xs leading-relaxed text-slate-300">
          <strong className="text-white">Public Driver Surface:</strong> Displays only
          operator-approved and published warnings. Internal camera feeds, operator notes, and
          responder locations are never exposed here.
        </div>

        <section aria-label="Published corridor warnings" className="space-y-3">
          {publishedWarnings.length === 0 ? (
            <div className="rounded-xl border border-slate-800 bg-[#0c1c34] p-6 text-center text-sm text-slate-300">
              No active published warnings for NH-XX.
            </div>
          ) : (
            publishedWarnings.map((warning) => (
              <article
                key={warning.id}
                className="rounded-xl border border-amber-500/40 bg-[#0c1c34] p-5 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded bg-amber-500/20 px-2.5 py-0.5 text-xs font-semibold uppercase text-amber-300">
                    {warning.severity} · {warning.highwayCode}
                  </span>
                  <span className="text-[11px] text-slate-400">
                    Updated: {formatIstTimestamp(warning.lastUpdatedAt)}
                  </span>
                </div>
                <p className="text-xs font-medium text-[#6ea0ff]">{warning.segmentName}</p>
                <h2 className="text-base font-semibold text-white">{warning.headline}</h2>
                <p className="text-sm text-slate-200">{warning.recommendedAction}</p>
                <p className="text-[11px] text-slate-400 pt-1 border-t border-slate-800">
                  {warning.isSimulated ? "Demo / Simulated warning" : "Operator-Approved Advisory"}
                </p>
              </article>
            ))
          )}
        </section>
      </main>
    </div>
  );
}

export default function DriverPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#061120] p-8 text-sm text-slate-300">
          Loading published advisories...
        </div>
      }
    >
      <DriverWarningsContent />
    </Suspense>
  );
}
