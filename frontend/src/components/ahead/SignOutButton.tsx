"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export default function SignOutButton({ className = "" }: { className?: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  async function handleSignOut() {
    setLoading(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      router.push("/login");
      router.refresh();
    } finally {
      setLoading(false);
    }
  }

  return (
    <button
      type="button"
      onClick={handleSignOut}
      disabled={loading}
      className={`inline-flex items-center justify-center rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-[#0b1d33] transition hover:bg-slate-100 disabled:opacity-60 ${className}`}
    >
      {loading ? "Signing out..." : "Sign out"}
    </button>
  );
}
