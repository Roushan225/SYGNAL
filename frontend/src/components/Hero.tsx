"use client";

import HeroPhone from "./HeroPhone";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import gsap from "gsap";
import { navigateTo } from "@/lib/progress";
import "./hero.css";

const LINKS = [
  { label: "Problem", id: "problem" },
  { label: "How it works", id: "built" },
  { label: "Demo", id: "story" },
  { label: "Team", id: "team" },
];

const go = (id: string) => navigateTo(`#${id}`);

const Arrow = () => (
  <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden>
    <path d="M3 9h11M10 4.5 14.5 9 10 13.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export default function Hero() {
  const root = useRef<HTMLElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const mm = gsap.matchMedia();

    mm.add("(prefers-reduced-motion: no-preference)", () => {
      const ctx = gsap.context(() => {
        // 1. arrival: the lamp ignites, then the words rise out of their masks
        const intro = gsap.timeline({ defaults: { ease: "expo.out" } });
        intro
          .from(".h-disc-wrap", { scale: 0.55, opacity: 0, duration: 1.8, transformOrigin: "70% 70%" }, 0)
          .from(".h-fog", { xPercent: -40, opacity: 0, duration: 2.4, stagger: 0.15 }, 0.2)
          .from(".h-nav > *", { opacity: 0, y: -12, duration: 0.9, stagger: 0.07 }, 0.15)
          .from(".h-word > span", { yPercent: 115, duration: 1.2, stagger: 0.09 }, 0.25)
          .from(".h-lede", { opacity: 0, y: 24, duration: 1 }, 0.7)
          .from(".h-cta > *", { opacity: 0, y: 18, duration: 0.9, stagger: 0.08 }, 0.85)
          .from(".h-live", { opacity: 0, y: 12, duration: 0.9 }, 1.1);

        // 2. idle: the page never sits still. A slow brake-light breath, with rings leaving the lamp.
        gsap.to(".h-disc", { scale: 1.035, duration: 2.4, ease: "sine.inOut", yoyo: true, repeat: -1 });
        gsap.to(".h-core", { scale: 1.12, opacity: 1, duration: 2.4, ease: "sine.inOut", yoyo: true, repeat: -1 });
        gsap.fromTo(
          ".h-ring",
          { scale: 1, opacity: 0.22 },
          { scale: 1.32, opacity: 0, duration: 4.8, ease: "power1.out", repeat: -1, stagger: 2.4 },
        );
        gsap.to(".h-dot", { opacity: 0.2, duration: 1.2, ease: "sine.inOut", yoyo: true, repeat: -1 });

        // fog drifts across the lamp at three different speeds
        gsap.to(".h-fog.f1", { xPercent: 38, duration: 17, ease: "sine.inOut", yoyo: true, repeat: -1 });
        gsap.to(".h-fog.f2", { xPercent: -30, duration: 23, ease: "sine.inOut", yoyo: true, repeat: -1 });
        gsap.to(".h-fog.f3", { xPercent: 34, duration: 29, ease: "sine.inOut", yoyo: true, repeat: -1 });

        // 3. pointer: the lamp and fog lean toward the cursor at different depths
        const fine = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
        const cleanups: Array<() => void> = [];
        if (fine) {
          const lamp = gsap.quickTo(".h-disc-par", "x", { duration: 1.4, ease: "power3.out" });
          const lampY = gsap.quickTo(".h-disc-par", "y", { duration: 1.4, ease: "power3.out" });
          const fog = gsap.quickTo(".h-fog-par", "x", { duration: 1.8, ease: "power3.out" });
          const fogY = gsap.quickTo(".h-fog-par", "y", { duration: 1.8, ease: "power3.out" });
          const copy = gsap.quickTo(".h-title", "x", { duration: 1.6, ease: "power3.out" });
          const onMove = (e: PointerEvent) => {
            const nx = e.clientX / window.innerWidth - 0.5;
            const ny = e.clientY / window.innerHeight - 0.5;
            lamp(nx * -26);
            lampY(ny * -22);
            fog(nx * -64);
            fogY(ny * -34);
            copy(nx * 8);
          };
          window.addEventListener("pointermove", onMove, { passive: true });
          cleanups.push(() => window.removeEventListener("pointermove", onMove));
        }

        // 4. scroll does not slide the page away: the lamp swells and the words stand back
        const lampScroll = gsap.quickSetter(".h-disc-wrap", "scale");
        const copyY = gsap.quickSetter(".h-copy", "y", "px");
        const copyO = gsap.quickSetter(".h-copy", "opacity");
        let raf = 0;
        const onScroll = () => {
          cancelAnimationFrame(raf);
          raf = requestAnimationFrame(() => {
            const p = Math.min(1, Math.max(0, window.scrollY / window.innerHeight));
            lampScroll(1 + p * 0.5);
            copyY(p * -48);
            copyO(1 - p * 0.9);
          });
        };
        window.addEventListener("scroll", onScroll, { passive: true });
        cleanups.push(() => {
          window.removeEventListener("scroll", onScroll);
          cancelAnimationFrame(raf);
        });

        return () => cleanups.forEach((c) => c());
      }, el);
      return () => ctx.revert();
    });

    return () => mm.revert();
  }, []);

  const handleNav = (id: string) => {
    setMenuOpen(false);
    go(id);
  };

  return (
    <header ref={root} className="h-hero">
      <a className="skip-link" href="#main-content" onClick={(e) => { e.preventDefault(); navigateTo("#problem"); }}>
        Skip to content
      </a>

      <div className="h-stage" aria-hidden>
        <div className="h-disc-wrap">
          <div className="h-disc-par h-layer">
            <div className="h-ring" />
            <div className="h-ring" />
            <div className="h-disc" />
            <div className="h-core" />
            <div className="h-fog-par h-layer">
              <div className="h-fog f1" />
              <div className="h-fog f2" />
              <div className="h-fog f3" />
            </div>
          </div>
        </div>
        <HeroPhone />
      </div>

      <nav className="h-nav" aria-label="Main">
        <a className="h-brand" href="#" onClick={(e) => { e.preventDefault(); navigateTo(0); }}>
          SYGNAL
        </a>
        <ul>
          {LINKS.map((l) => (
            <li key={l.id}>
              <a href={`#${l.id}`} onClick={(e) => { e.preventDefault(); handleNav(l.id); }}>{l.label}</a>
            </li>
          ))}
        </ul>
        <div className="h-nav-actions">
          <button
            type="button"
            className="h-toggle"
            aria-expanded={menuOpen}
            aria-controls="mobile-nav"
            aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
            onClick={() => setMenuOpen((o) => !o)}
          >
            <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden>
              {menuOpen ? (
                <path d="M4 4l12 12M16 4L4 16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              ) : (
                <path d="M3 5h14M3 10h14M3 15h14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              )}
            </svg>
          </button>
          <Link href="/login" className="h-btn sm" style={{ background: "transparent", color: "var(--navy)", border: "1px solid var(--border)" }}>
            Open AHEAD
          </Link>
          <button type="button" className="h-btn sm" onClick={() => handleNav("story")}>
            Watch the demo
          </button>
        </div>
      </nav>

      {menuOpen && (
        <div id="mobile-nav" className="h-mobile-nav" role="region" aria-label="Mobile navigation">
          {LINKS.map((l) => (
            <a key={l.id} href={`#${l.id}`} onClick={(e) => { e.preventDefault(); handleNav(l.id); }}>{l.label}</a>
          ))}
          <Link href="/login" onClick={() => setMenuOpen(false)}>
            Open AHEAD
          </Link>
        </div>
      )}

      <div className="h-main">
        <div className="h-copy">
          <h1 className="h-title" aria-label="Warn the cars behind.">
            {["Warn", "the", "cars", "behind."].map((w) => (
              <span className="h-word" key={w} aria-hidden>
                <span>{w}</span>
              </span>
            ))}
          </h1>
          <p className="h-lede">
            SYGNAL spots traffic that has suddenly stopped in fog and warns the cars behind, 250 to 300 metres before they could see it. No app needed.
          </p>
          <div className="h-cta">
            <button type="button" className="h-btn" onClick={() => handleNav("story")}>
              Watch the demo
              <Arrow />
            </button>
          </div>
        </div>
      </div>

      <p className="h-live">
        <span className="h-dot" aria-hidden />
        WeMakeDevs × AWS Winter Hacks
      </p>
    </header>
  );
}
