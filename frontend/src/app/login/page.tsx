"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

const DEMO_ACCOUNTS = [
  {
    email: "admin@ahead.demo",
    role: "Highway Control Room Admin",
    scope: "All zones (Zone A, B, C) · NH-XX",
  },
  {
    email: "zone-a@ahead.demo",
    role: "Zone A Operator",
    scope: "Zone A only (Cameras 1–3)",
  },
  {
    email: "zone-b@ahead.demo",
    role: "Zone B Operator",
    scope: "Zone B only (Cameras 4–6)",
  },
  {
    email: "responder@ahead.demo",
    role: "Field Responder",
    scope: "Assigned unit tasks (Patrol P-04)",
  },
  {
    email: "driver@ahead.demo",
    role: "Driver / Public User",
    scope: "Public Driver PWA warnings",
  },
];

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function submitLogin(payload: {
    email: string;
    password?: string;
    demoQuickLogin?: boolean;
  }) {
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { redirectTo?: string; error?: string };
      if (!res.ok) {
        setError(data.error ?? "Sign-in failed.");
        return;
      }
      router.push(data.redirectTo ?? "/dashboard");
      router.refresh();
    } catch {
      setError("Network error while signing in.");
    } finally {
      setLoading(false);
    }
  }

  function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    void submitLogin({ email, password, demoQuickLogin: false });
  }

  return (
    <div className="min-h-screen bg-[#f7f6f2] text-[#0b1d33] flex flex-col">
      <header className="border-b border-slate-200 bg-white px-6 py-4 flex items-center justify-between">
        <Link href="/" className="text-lg font-bold tracking-tight text-[#0b1d33]">
          SYGNAL <span className="font-normal text-slate-400">/ AHEAD</span>
        </Link>
        <div className="flex items-center gap-4 text-sm">
          <Link href="/driver" className="text-[#2457d6] font-medium hover:underline">
            Public Driver View
          </Link>
          <Link href="/" className="text-slate-600 hover:text-[#0b1d33]">
            ← Back to landing page
          </Link>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-6">
        <div className="max-w-4xl w-full grid gap-8 md:grid-cols-2">
          <section className="rounded-xl border border-slate-200 bg-white p-8 shadow-sm">
            <span className="inline-block rounded bg-blue-50 border border-blue-200 px-2.5 py-0.5 text-xs font-semibold text-[#2457d6]">
              Role-Aware Sign In
            </span>
            <h1 className="mt-3 text-2xl font-semibold tracking-tight text-[#0b1d33]">
              Sign in to AHEAD
            </h1>
            <p className="mt-1.5 text-sm text-slate-600">
              One sign-in flow routes you to your authorized highway, zone, responder, or driver workspace.
            </p>

            <form onSubmit={handleFormSubmit} className="mt-6 space-y-4">
              <div>
                <label htmlFor="email" className="block text-sm font-medium text-[#0b1d33]">
                  Email
                </label>
                <input
                  id="email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@ahead.demo"
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-[#0b1d33] focus:border-[#2457d6] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="password" className="block text-sm font-medium text-[#0b1d33]">
                  Password
                </label>
                <input
                  id="password"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="ahead-demo-login"
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-[#0b1d33] focus:border-[#2457d6] focus:outline-none"
                />
              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
                >
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-md bg-[#2457d6] px-4 py-2.5 text-sm font-medium text-white transition hover:bg-[#1b44ab] disabled:opacity-60"
              >
                {loading ? "Signing in..." : "Sign in"}
              </button>
            </form>

            <p className="mt-4 text-xs text-slate-500">
              Demo password for manual sign-in: <code className="rounded bg-slate-100 px-1.5 py-0.5">ahead-demo-login</code>
            </p>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-8 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="inline-block rounded bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                Development / Demo Mode Only
              </span>
            </div>
            <h2 className="mt-3 text-lg font-semibold text-[#0b1d33]">
              Quick-Select Demo Accounts
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Select a role below to test server-side scope enforcement. Zone operators are restricted to their assigned zone only.
            </p>

            <div className="mt-4 space-y-2.5">
              {DEMO_ACCOUNTS.map((acct) => (
                <button
                  key={acct.email}
                  type="button"
                  disabled={loading}
                  onClick={() => void submitLogin({ email: acct.email, demoQuickLogin: true })}
                  className="w-full text-left rounded-lg border border-slate-200 bg-slate-50/70 px-4 py-3 transition hover:border-[#2457d6] hover:bg-blue-50/40 disabled:opacity-60"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-[#0b1d33]">{acct.role}</span>
                    <span className="text-xs font-mono text-[#2457d6]">{acct.email}</span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-600">{acct.scope}</p>
                </button>
              ))}
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
