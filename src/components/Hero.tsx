"use client";

import { useEffect, useRef } from "react";

// First screen: names Veil and says what it is. The road picture sits under fog that clears where the pointer is,
// the same way a driver only sees what is close. With no pointer the clearing drifts along the road by itself.
export default function Hero() {
  const pic = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = pic.current;
    if (!el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    let lastMove = -1e9;
    let tx = 0.5, ty = 0.7; // target clearing, as a fraction of the picture
    let x = tx, y = ty;

    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      tx = (e.clientX - r.left) / r.width;
      ty = (e.clientY - r.top) / r.height;
      lastMove = performance.now();
    };
    window.addEventListener("pointermove", onMove, { passive: true });

    const loop = (t: number) => {
      if (t - lastMove > 2500) {
        // idle: the clearing travels up and down the road, so the stopped car is found
        const k = (Math.sin(t / 2600) + 1) / 2;
        tx = 0.5 + Math.sin(t / 3900) * 0.06;
        ty = 0.78 - k * 0.38;
      }
      x += (tx - x) * 0.08;
      y += (ty - y) * 0.08;
      el.style.setProperty("--x", `${(x * 100).toFixed(2)}%`);
      el.style.setProperty("--y", `${(y * 100).toFixed(2)}%`);
      if (!reduce) raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    if (reduce) {
      el.style.setProperty("--x", "50%");
      el.style.setProperty("--y", "42%");
    }
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", onMove);
    };
  }, []);

  const goDown = () => document.getElementById("story")?.scrollIntoView({ behavior: "smooth" });

  return (
    <section className="hero" aria-labelledby="hero-title">
      <div className="hero-copy">
        <p className="hero-lede rise" style={{ ["--d" as string]: "0.15s" }}>
          A warning that reaches the drivers behind a stopped car in fog, with no app to install.
        </p>
        <button className="hero-go rise" style={{ ["--d" as string]: "0.3s" }} onClick={goDown}>
          See it happen
        </button>
        <h1 id="hero-title" className="hero-title rise" style={{ ["--d" as string]: "0s" }}>
          Veil
        </h1>
        <p className="hero-by rise" style={{ ["--d" as string]: "0.45s" }}>
          By Dev Chalana · Simulated demo
        </p>
      </div>

      <div ref={pic} className="hero-pic rise" style={{ ["--d" as string]: "0.2s" }} role="img" aria-label="A foggy highway at dawn. Three cars ahead, the furthest one stopped with its hazard lights on.">
        <svg viewBox="0 0 600 800" preserveAspectRatio="xMidYMid slice" aria-hidden>
          <rect width="600" height="800" fill="#dfe6ea" />
          <rect width="600" height="330" fill="#e9eef1" />
          {/* verges and road */}
          <polygon points="0,800 0,330 600,330 600,800" fill="#9fb0a4" />
          <polygon points="40,800 262,330 338,330 560,800" fill="#56626b" />
          <polygon points="262,330 338,330 340,330 260,330" fill="#56626b" />
          {/* lane dashes */}
          {[0, 1, 2, 3, 4, 5].map((i) => {
            const t0 = i / 6, t1 = t0 + 0.07;
            const y0 = 800 - t0 * 470, y1 = 800 - t1 * 470;
            const w0 = 2 + (1 - t0) * 7, w1 = 2 + (1 - t1) * 7;
            return <polygon key={i} points={`${300 - w0},${y0} ${300 + w0},${y0} ${300 + w1},${y1} ${300 - w1},${y1}`} fill="#eef1f3" opacity={0.85 - t0 * 0.5} />;
          })}
          {/* car near */}
          <g>
            <rect x="215" y="585" width="170" height="82" rx="14" fill="#2b3238" />
            <rect x="238" y="600" width="124" height="24" rx="8" fill="#3d464e" />
            <rect x="224" y="636" width="36" height="14" rx="5" fill="#e0432b" />
            <rect x="340" y="636" width="36" height="14" rx="5" fill="#e0432b" />
          </g>
          {/* car middle */}
          <g>
            <rect x="262" y="470" width="76" height="40" rx="8" fill="#39424a" />
            <rect x="268" y="487" width="17" height="8" rx="3" fill="#e0432b" />
            <rect x="315" y="487" width="17" height="8" rx="3" fill="#e0432b" />
          </g>
          {/* car far, stopped, hazards on */}
          <g>
            <rect x="282" y="372" width="36" height="20" rx="5" fill="#46515a" />
            <rect x="284" y="381" width="9" height="5" rx="2" className="hz" fill="#f0a02b" />
            <rect x="307" y="381" width="9" height="5" rx="2" className="hz" fill="#f0a02b" />
          </g>
        </svg>
        <div className="hero-fog" aria-hidden />
      </div>
    </section>
  );
}
