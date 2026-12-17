"use client";

import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { navigateTo } from "@/lib/progress";

const LINKS = [
  { label: "Problem", id: "problem" },
  { label: "How it works", id: "how" },
  { label: "Demo", id: "story" },
  { label: "Team", id: "team" },
];

const go = (id: string) => navigateTo(`#${id}`);

// The product shown plainly: a top-down road, a stopped car ahead, a car approaching, and the warning that reaches it.
function Visual() {
  return (
    <div className="viz" role="img" aria-label="Simulated: a car approaches stopped traffic in fog, a phone warning arrives and the car brakes in time.">
      <svg viewBox="0 0 560 700" preserveAspectRatio="xMidYMid meet" aria-hidden>
        <rect x="-400" y="-600" width="1360" height="1900" fill="#0b1d33" />
        <rect x="120" y="-600" width="320" height="1900" fill="#112a49" />
        {[0, 1].map((i) => (
          <line key={i} x1={226 + i * 108} x2={226 + i * 108} y1="-600" y2="1300" stroke="#e8eef6" strokeOpacity="0.22" strokeWidth="2" strokeDasharray="22 26" className="dash" />
        ))}
        {/* tower */}
        <g transform="translate(500 210)" stroke="#e8eef6" strokeWidth="2.5" fill="none" strokeLinecap="round">
          <path d="M0 0 L-16 78 M0 0 L16 78 M-9 40 L9 40 M-13 60 L13 60" />
          <circle className="ping" cx="0" cy="-8" r="6" stroke="#6ea0ff" />
          <circle className="ping p2" cx="0" cy="-8" r="6" stroke="#6ea0ff" />
        </g>
        {/* stopped traffic */}
        <g>
          <g transform="translate(258 96)">
            <rect width="44" height="84" rx="10" fill="#e8eef6" />
            <rect x="5" y="74" width="9" height="5" rx="2" className="hz" fill="#6ea0ff" />
            <rect x="30" y="74" width="9" height="5" rx="2" className="hz" fill="#6ea0ff" />
          </g>
          <g transform="translate(366 150)">
            <rect width="44" height="84" rx="10" fill="#c3cfde" />
            <rect x="5" y="74" width="9" height="5" rx="2" className="hz" fill="#6ea0ff" />
            <rect x="30" y="74" width="9" height="5" rx="2" className="hz" fill="#6ea0ff" />
          </g>
        </g>
        {/* the warning, tower to the approaching car */}
        <line id="warn" x1="500" y1="205" x2="302" y2="470" stroke="#6ea0ff" strokeWidth="2.5" strokeDasharray="6 8" strokeLinecap="round" />
        {/* approaching car */}
        <g id="car" transform="translate(258 900)">
          <rect width="44" height="84" rx="10" fill="#ffffff" />
          <rect id="tl1" x="5" y="74" width="9" height="5" rx="2" fill="#9fb2c8" />
          <rect id="tl2" x="30" y="74" width="9" height="5" rx="2" fill="#9fb2c8" />
        </g>
      </svg>
      <div className="alert" id="alert">
        <div className="alert-top">
          <span>Message</span>
          <span>now</span>
        </div>
        <p className="alert-title">Stopped traffic ahead</p>
        <p className="alert-body">This highway, northbound, about 300 m ahead. Slow down now.</p>
        <p className="alert-note">Simulated alert · telecom delivery is roadmap</p>
      </div>
    </div>
  );
}

export default function Hero() {
  const root = useRef<HTMLElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const mm = gsap.matchMedia();

    mm.add("(prefers-reduced-motion: no-preference)", () => {
      const q = (s: string) => el.querySelector(s) as Element;
      // entrance: headline words rise out of a mask, then the rest follows
      const intro = gsap.timeline({ defaults: { ease: "expo.out" } });
      intro
        .from(".nav > *", { opacity: 0, y: -12, duration: 0.8, stagger: 0.06 }, 0)
        .from(".word > span", { yPercent: 110, duration: 1.1, stagger: 0.09 }, 0.1)
        .from(".hero-lede", { opacity: 0, y: 22, duration: 0.9 }, 0.55)
        .from(".hero-cta > *", { opacity: 0, y: 18, duration: 0.8, stagger: 0.08 }, 0.7)
        .from(".viz", { clipPath: "inset(100% 0% 0% 0%)", duration: 1.3, ease: "expo.inOut" }, 0.15)
        .from(".viz svg", { scale: 1.12, duration: 1.8 }, 0.15);

      // the product loop: the car approaches, the warning arrives, the car brakes in time
      const car = q("#car");
      const warn = q("#warn") as SVGLineElement;
      const alert = q("#alert");
      const len = 330;
      gsap.set(alert, { opacity: 0, y: 24 });
      gsap.set(warn, { strokeDasharray: "6 8", opacity: 0 });
      const loop = gsap.timeline({ repeat: -1, repeatDelay: 0.6, delay: 1.4 });
      loop
        .set(car, { y: 900 })
        .set(["#tl1", "#tl2"], { attr: { fill: "#9fb2c8" } })
        .to(car, { y: 430, duration: 3, ease: "none" })
        .to(warn, { opacity: 1, duration: 0.3 }, 1.5)
        .fromTo(warn, { strokeDashoffset: 0 }, { strokeDashoffset: -140, duration: 1.4, ease: "none" }, 1.5)
        .to(alert, { opacity: 1, y: 0, duration: 0.7, ease: "back.out(1.5)" }, 2.1)
        .to(["#tl1", "#tl2"], { attr: { fill: "#ff6b57" }, duration: 0.15 }, 2.9)
        .to(car, { y: 300, duration: 1.5, ease: "power3.out" }, 2.9)
        .to(warn, { opacity: 0, duration: 0.4 }, 3.6)
        .to({}, { duration: 2.2 })
        .to([alert, car], { opacity: 0, duration: 0.5 })
        .set(car, { opacity: 1 })
        .set(alert, { y: 24 });
      void len;
    });

    return () => mm.revert();
  }, []);

  const handleNav = (id: string) => {
    setMenuOpen(false);
    go(id);
  };

  return (
    <header ref={root} className="hero">
      <a className="skip-link" href="#main-content" onClick={(e) => { e.preventDefault(); navigateTo("#problem"); }}>
        Skip to content
      </a>
      <nav className="nav" aria-label="Main">
        <a className="brand" href="#" onClick={(e) => { e.preventDefault(); navigateTo(0); }}>
          SYGNAL
        </a>
        <ul>
          {LINKS.map((l) => (
            <li key={l.id}>
              <a href={`#${l.id}`} onClick={(e) => { e.preventDefault(); handleNav(l.id); }}>
                {l.label}
              </a>
            </li>
          ))}
        </ul>
        <div className="nav-actions">
          <button
            type="button"
            className="nav-toggle"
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
          <button type="button" className="btn" onClick={() => handleNav("story")}>
            Watch the demo
          </button>
        </div>
      </nav>

      {menuOpen && (
        <div id="mobile-nav" className="mobile-nav" role="region" aria-label="Mobile navigation">
          {LINKS.map((l) => (
            <a key={l.id} href={`#${l.id}`} onClick={(e) => { e.preventDefault(); handleNav(l.id); }}>
              {l.label}
            </a>
          ))}
        </div>
      )}

      <div className="hero-main">
        <div className="hero-copy">
          <h1 className="hero-title">
            {["Warn", "the", "cars", "behind."].map((w) => (
              <span className="word" key={w}>
                <span>{w}</span>
              </span>
            ))}
          </h1>
          <p className="hero-lede">
            SYGNAL spots traffic that has suddenly stopped in fog and warns the cars behind early enough to brake. Shown here in simulation; delivery over a telecom alert channel is the next step.
          </p>
          <div className="hero-cta">
            <button type="button" className="btn btn-lg" onClick={() => handleNav("story")}>
              Watch the demo
              <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden>
                <path d="M3 9h11M10 4.5 14.5 9 10 13.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            <span className="by">WeMakeDevs × AWS Winter Hacks · Simulated demo</span>
          </div>
        </div>
        <Visual />
      </div>
    </header>
  );
}
