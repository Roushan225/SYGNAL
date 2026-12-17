"use client";

import { useEffect, useRef, useState } from "react";
import IPhoneMockup from "./ui/iphone-mockup";
import "./phone-section.css";

const PW = 417; // 393 + 2 * 12 bezel
const PH = 876; // 852 + 2 * 12 bezel

export default function PhoneSection() {
  const ref = useRef<HTMLElement>(null);
  const [scale, setScale] = useState(0.8);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => setScale(Math.min(1, (window.innerHeight * 0.8) / PH, (window.innerWidth - 40) / PW));
    fit();
    let raf = 0;
    const upd = () => {
      raf = 0;
      const r = el.getBoundingClientRect();
      const travel = Math.max(1, r.height - window.innerHeight);
      const p = Math.min(1, Math.max(0, -r.top / (travel * 0.65)));
      el.style.setProperty("--p", String(p));
      el.dataset.view = p > 0.5 ? "1" : "0";
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(upd); };
    upd();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    window.addEventListener("resize", fit);

    const route = el.querySelector<SVGPathElement>("#ph-route");
    const car = el.querySelector<SVGGElement>("#ph-car");
    const dist = el.querySelector<HTMLElement>("#ph-dist");
    const len = route ? route.getTotalLength() : 0;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const place = (p: number) => {
      if (!route || !car) return;
      const pt = route.getPointAtLength(len * p);
      car.setAttribute("transform", `translate(${pt.x} ${pt.y})`);
      if (dist) dist.textContent = `${Math.max(60, Math.round((500 - 440 * (p / 0.84)) / 10) * 10)} m`;
    };
    place(reduce ? 0.3 : 0.02);
    let timer = 0;
    let t0 = 0;
    const io = new IntersectionObserver(([e]) => {
      el.classList.toggle("live", e.isIntersecting);
      window.clearInterval(timer);
      if (e.isIntersecting && !reduce) {
        t0 = performance.now();
        timer = window.setInterval(() => place(0.02 + 0.82 * (((performance.now() - t0) / 9000) % 1)), 60);
      }
    }, { threshold: 0.1 });
    io.observe(el);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      window.removeEventListener("resize", fit);
      window.clearInterval(timer);
      if (raf) cancelAnimationFrame(raf);
      io.disconnect();
    };
  }, []);

  return (
    <section ref={ref} id="alert" className="ph" aria-labelledby="ph-h" data-view="0">
      <div className="ph-sticky">
        <h2 id="ph-h" className="ph-h">The warning lands <span>where the driver already looks.</span></h2>

        <div className="ph-side ph-side-l">
          <h3>Works without a map.</h3>
          <p>An ordinary notification, in Hindi or English, 250 to 300 metres before the stopped traffic. No app to open.</p>
        </div>
        <div className="ph-side ph-side-r">
          <h3>Works with a map too.</h3>
          <p>Add any map and the same warning shows on the route, with the distance counting down as you drive towards it.</p>
        </div>

        <span className="ph-glow" aria-hidden />
        <div className="ph-phone">
          <div className="ph-box" style={{ width: PW * scale, height: PH * scale }}>
            <IPhoneMockup
              model="15-pro"
              color="#ffffff"
              scale={scale}
              safeArea={false}
              innerShadow={false}
              screenBg="#a80400"
              shadow="0 0 0 1px rgba(21,18,15,0.12), 0 40px 80px rgba(21,18,15,0.28), 0 8px 18px rgba(21,18,15,0.2)"
            >
              <div className="ph-view ph-view-a">
                <div className="ph-wall" aria-hidden />
                <p className="ph-date">Tuesday 16 December</p>
                <p className="ph-time">6:42</p>
                <div className="ph-note">
                  <span className="ph-ico"><i /></span>
                  <div><p className="ph-nt"><b>SYGNAL</b><i>now</i></p><p className="ph-nh">Accident in fog ahead</p><p className="ph-nb">500 m ahead. Please reduce your speed.</p></div>
                </div>
              </div>
              <div className="ph-view ph-view-b">
<svg className="ph-map" viewBox="0 0 393 852" aria-hidden>
              <rect width="393" height="852" fill="#ebe9e3" />
              <rect x="248" y="96" width="130" height="96" rx="14" fill="#cfe6c8" />
              <rect x="18" y="590" width="110" height="130" rx="14" fill="#cfe6c8" />
              <path d="M0 400 C60 380 90 450 150 470 C210 490 240 560 230 640 L0 700 Z" fill="#aed6e3" />
              <g stroke="#fff" strokeWidth="12" fill="none" strokeLinecap="round">
                <path d="M-10 150 H410" /><path d="M-10 330 H410" /><path d="M-10 580 H410" /><path d="M-10 760 H410" />
                <path d="M70 -10 V860" /><path d="M335 -10 V860" /><path d="M-10 60 L410 250" />
              </g>
              <g stroke="#d9d6cd" strokeWidth="1.5" fill="none">
                <path d="M-10 144 H410" /><path d="M-10 324 H410" /><path d="M-10 574 H410" /><path d="M-10 754 H410" /><path d="M64 -10 V860" /><path d="M329 -10 V860" />
              </g>
              <path d="M120 880 C120 720 262 690 262 540 S200 330 200 250 C200 170 240 80 240 -20" fill="none" stroke="#e8b83a" strokeWidth="26" strokeLinecap="round" />
              <path d="M120 880 C120 720 262 690 262 540 S200 330 200 250 C200 170 240 80 240 -20" fill="none" stroke="#fbe08a" strokeWidth="20" strokeLinecap="round" />
              <path id="ph-route" d="M120 880 C120 720 262 690 262 540 S200 330 200 250" fill="none" stroke="#fff" strokeWidth="14" strokeLinecap="round" />
              <path d="M120 880 C120 720 262 690 262 540 S200 330 200 250" fill="none" stroke="#e10600" strokeWidth="9" strokeLinecap="round" />
              <circle className="ph-pulse" cx="200" cy="250" r="26" fill="#e10600" opacity="0.3" />
              <circle cx="200" cy="250" r="17" fill="#15120f" stroke="#fff" strokeWidth="4" />
              <path d="M200 242 v9 M200 256 v.1" stroke="#fff" strokeWidth="3.4" strokeLinecap="round" />
              <g id="ph-car"><circle className="ph-me" r="22" fill="#e10600" opacity="0.25" /><circle r="11" fill="#15120f" stroke="#fff" strokeWidth="4" /></g>
            </svg>
            <div className="ph-top"><span>6:42</span><span>5G ▮▮▮</span></div>
            <div className="ph-alert">
              <span className="ph-ico"><i /></span>
              <div><p className="ph-ah">Accident ahead in fog</p><p className="ph-ab"><b id="ph-dist">500 m</b> ahead. Please reduce your speed.</p></div>
            </div>
            <div className="ph-limit" aria-hidden>60</div>
            <div className="ph-sheet">
              <p className="ph-sh">Highway, towards the next exit</p>
              <p className="ph-ss">Dense fog · visibility 40 m</p>
              <div className="ph-chips"><span className="ph-chip ph-chip-r">Slow down</span><span className="ph-chip">Keep lane</span></div>
            </div>
              </div>
            </IPhoneMockup>
          </div>
        </div>
      </div>
    </section>
  );
}
