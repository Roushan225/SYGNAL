"use client";

import { useEffect, useState } from "react";
import { navigateTo } from "@/lib/progress";

// A way out of the 3D demo for people who have seen it: shown only while the demo is on screen.
export default function SkipDemo() {
  const [show, setShow] = useState(false);

  useEffect(() => {
    const demo = document.querySelector(".story-section");
    if (!demo) return;
    const io = new IntersectionObserver(([e]) => setShow(e.isIntersecting), { rootMargin: "-20% 0px -20% 0px" });
    io.observe(demo);
    return () => io.disconnect();
  }, []);

  return (
    <button
      type="button"
      className={`skip-demo${show ? " on" : ""}`}
      onClick={() => navigateTo("#built")}
      tabIndex={show ? 0 : -1}
      aria-hidden={!show}
    >
      Skip demo
      <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden>
        <path d="M10 3v13M4.5 10.5 10 16l5.5-5.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </button>
  );
}
