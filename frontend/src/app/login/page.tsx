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
    email: "driver@ahead.demo",
    role: "Driver / Public User",
    scope: "Public Driver navigation & live warnings",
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
    <div className="relative min-h-screen bg-[#f7f5f1] text-[#15120f] flex flex-col overflow-hidden">
      {/* Subtle editorial red aura */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_55%_40%_at_80%_20%,rgba(225,6,0,0.08),transparent_70%),radial-gradient(ellipse_45%_35%_at_15%_85%,rgba(225,6,0,0.05),transparent_70%)]"
      />

      {/* Editorial Top Bar */}
      <header className="relative z-10 border-b border-[#15120f]/10 bg-[#f7f5f1]/90 backdrop-blur px-6 py-4 flex items-center justify-between gap-3">
        <Link
          href="/"
          className="inline-flex items-center gap-2.5 text-lg font-bold tracking-wide text-[#15120f]"
        >
          <span className="h-2.5 w-2.5 rounded-full bg-[#e10600]" aria-hidden="true" />
          <span>SYGNAL</span>
        </Link>
        <nav className="flex items-center gap-3 text-xs font-medium">
          <Link
            href="/driver"
            className="rounded-full border border-[#15120f]/20 bg-white px-4 py-1.5 font-semibold text-[#15120f] transition hover:border-[#e10600] hover:text-[#e10600]"
          >
            Public Driver View
          </Link>
          <Link
            href="/"
            className="px-2 py-1.5 text-[#6b645c] transition hover:text-[#15120f]"
          >
            ← Back to landing
          </Link>
        </nav>
      </header>

      {/* Main Content */}
      <main className="relative z-10 flex-1 flex items-center justify-center p-5 md:p-8">
        <div className="max-w-4xl w-full space-y-6">
          {/* Editorial Intro Strip */}
          <div className="text-center md:text-left space-y-1.5">
            <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#e10600]">
              Early Warning Highway Platform
            </p>
            <h1 className="text-3xl md:text-4xl font-bold tracking-tight text-[#15120f]">
              Sign in to SYGNAL<span className="text-[#e10600]">.</span>
            </h1>
            <p className="text-sm text-[#6b645c] max-w-xl">
              One role-aware sign-in routes you straight to your authorized control room, zone view, responder desk, or driver navigation HUD.
            </p>
          </div>

          <div className="grid gap-6 md:grid-cols-2 items-stretch">
            {/* White Sign-In Form Card */}
            <section className="rounded-3xl border border-[#15120f]/15 bg-white p-7 md:p-8 shadow-[0_18px_45px_rgba(21,18,15,0.07)] flex flex-col">
              <span className="self-start rounded-full border border-[#e10600]/25 bg-[#fff5f5] px-3 py-1 text-[10px] font-bold uppercase tracking-widest text-[#e10600]">
                Role-Aware Access
              </span>
              <h2 className="mt-4 text-xl font-bold tracking-tight text-[#15120f]">
                Account credentials
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[#6b645c]">
                Enter your email and password to open your SYGNAL workspace.
              </p>

              <form onSubmit={handleFormSubmit} className="mt-6 space-y-4 flex-1 flex flex-col">
                <div>
                  <label
                    htmlFor="email"
                    className="block text-[11px] font-bold uppercase tracking-wider text-[#15120f]"
                  >
                    Email
                  </label>
                  <input
                    id="email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="admin@ahead.demo"
                    className="mt-1.5 w-full rounded-full border border-[#15120f]/15 bg-[#f7f5f1] px-4 py-2.5 text-sm text-[#15120f] placeholder-[#9c948b] transition focus:border-[#e10600] focus:bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="password"
                    className="block text-[11px] font-bold uppercase tracking-wider text-[#15120f]"
                  >
                    Password
                  </label>
                  <input
                    id="password"
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="ahead-demo-login"
                    className="mt-1.5 w-full rounded-full border border-[#15120f]/15 bg-[#f7f5f1] px-4 py-2.5 text-sm text-[#15120f] placeholder-[#9c948b] transition focus:border-[#e10600] focus:bg-white focus:outline-none"
                  />
                </div>

                {error && (
                  <div
                    role="alert"
                    className="rounded-xl border border-[#e10600]/40 bg-[#fff5f5] px-3.5 py-2.5 text-xs font-semibold text-[#a30500]"
                  >
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="mt-2 w-full rounded-full bg-[#e10600] px-5 py-3 text-xs font-bold uppercase tracking-widest text-white shadow-[0_10px_24px_rgba(225,6,0,0.28)] transition hover:bg-[#b80500] active:scale-[0.99] disabled:opacity-60"
                >
                  {loading ? "Signing in..." : "Sign in to SYGNAL"}
                </button>

                <p className="mt-auto pt-4 text-[11px] text-[#6b645c]">
                  Demo password:{" "}
                  <code className="rounded-full border border-[#15120f]/10 bg-[#f7f5f1] px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#15120f]">
                    ahead-demo-login
                  </code>
                </p>
              </form>
            </section>

            {/* Dark Editorial Demo Accounts Card */}
            <section className="rounded-3xl border border-[#15120f] bg-[#15120f] p-7 md:p-8 text-[#f7f5f1] shadow-[0_22px_50px_rgba(21,18,15,0.22)] flex flex-col">
              <span className="self-start rounded-full border border-[#ff5954]/40 bg-[#e10600]/20 px-3 py-1 text-[10px] font-bold uppercase tracking-widest text-[#ff6f6a]">
                Demo Mode · One Click
              </span>
              <h2 className="mt-4 text-xl font-bold tracking-tight text-white">
                Quick-Select Demo Accounts
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-white/65">
                Jump into any role to test server-side scope enforcement. Zone operators remain restricted to their assigned corridor zone.
              </p>

              <div className="mt-5 space-y-2.5 flex-1">
                {DEMO_ACCOUNTS.map((acct) => (
                  <button
                    key={acct.email}
                    type="button"
                    disabled={loading}
                    onClick={() => void submitLogin({ email: acct.email, demoQuickLogin: true })}
                    className="group w-full text-left rounded-2xl border border-white/12 bg-white/[0.04] px-4 py-3.5 transition hover:border-[#e10600] hover:bg-[#e10600]/15 disabled:opacity-60"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-white group-hover:text-white">
                        {acct.role}
                      </span>
                      <span className="text-[11px] font-mono text-[#ff6f6a] group-hover:text-white transition">
                        {acct.email}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-white/60 group-hover:text-white/80">
                      {acct.scope}
                    </p>
                  </button>
                ))}
              </div>
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}
