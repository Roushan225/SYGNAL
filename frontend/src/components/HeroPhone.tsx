"use client";

import { useEffect, useRef } from "react";
import { gsap } from "gsap";

const w = { fill: "none", stroke: "#fff", strokeWidth: 2.4, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };

export default function HeroPhone() {
  const tilt = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = tilt.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const ctx = gsap.context(() => {
      gsap.from(".hp-rise", { y: 140, opacity: 0, rotateX: 18, duration: 1.8, ease: "expo.out", delay: 0.5 });
      gsap.to(".hp-float", { y: -12, duration: 3.2, ease: "sine.inOut", yoyo: true, repeat: -1 });
      if (window.matchMedia("(hover: hover) and (pointer: fine)").matches) {
        const rx = gsap.quickTo(el, "rotationX", { duration: 1.2, ease: "power3.out" });
        const ry = gsap.quickTo(el, "rotationY", { duration: 1.2, ease: "power3.out" });
        const onMove = (e: PointerEvent) => {
          ry((e.clientX / window.innerWidth - 0.5) * 14);
          rx(-(e.clientY / window.innerHeight - 0.5) * 10);
        };
        window.addEventListener("pointermove", onMove, { passive: true });
        return () => window.removeEventListener("pointermove", onMove);
      }
    }, el);
    return () => ctx.revert();
  }, []);

  return (
    <div className="hp" aria-hidden>
      <div className="hp-rise">
        <div className="hp-float">
          <div className="hp-tilt" ref={tilt}>
            <div className="hp-body">
              <span className="hp-btn hp-b1" /><span className="hp-btn hp-b2" /><span className="hp-btn hp-b3" /><span className="hp-btn hp-b4" />
              <div className="hp-screen">
                <div className="hp-wall" />
                <div className="hp-island" />
                <div className="hp-status"><b>5G</b><span><i className="hp-bars" /><i className="hp-batt" /></span></div>
                <div className="hp-lock">
                  <p className="hp-date">Tuesday 16 December</p>
                  <p className="hp-time">6:42</p>
                </div>
                <div className="hp-notes">
                  <div className="hp-note hp-note-old">
                    <span className="hp-note-icon" style={{ background: "#4aa3ff" }}><svg viewBox="0 0 24 24" width="62%" height="62%"><path {...w} d="M7 17a3.5 3.5 0 0 1 .4-7A5 5 0 0 1 17 11a3 3 0 0 1 0 6z" /></svg></span>
                    <div><p className="hp-note-top"><b>Weather</b><span>6 min ago</span></p><p className="hp-note-title">Dense fog advisory</p><p className="hp-note-body">Visibility is down to 40 m on your route.</p></div>
                  </div>
                  <div className="hp-note hp-note-new">
                    <span className="hp-note-icon"><i /></span>
                    <div><p className="hp-note-top"><b>SYGNAL</b><span>now</span></p><p className="hp-note-title">Accident in fog ahead</p><p className="hp-note-body">300 m ahead. Please reduce your speed.</p></div>
                  </div>
                </div>
                <div className="hp-quick">
                  <span><svg viewBox="0 0 24 24" width="50%" height="50%"><path {...w} d="M9 3h6l-1 6h-4zM10 9v12h4V9" /></svg></span>
                  <span><svg viewBox="0 0 24 24" width="50%" height="50%"><path {...w} d="M5 8h3l1.5-2h5L16 8h3v10H5zM12 16a3 3 0 1 0 0-6 3 3 0 0 0 0 6z" /></svg></span>
                </div>
                <div className="hp-home" />
                <div className="hp-glass" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
