"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import Lenis from "lenis";
import { clamp01, smooth, story, visibilityAt } from "@/lib/progress";
import { chime, setSpeed, speakAlert, toggleSound } from "@/lib/audio";

const Scene = dynamic(() => import("./Scene"), { ssr: false });

const TRACK_VH = 1500;

// text labels that follow things in the 3D scene: id, words, when they appear and fade
const LABELS = [
  { id: "hero", text: "You are here", a: 0.64, b: 0.7, small: false },
  { id: "bc", text: "Warning goes out to the cars behind. Telecom delivery is roadmap", a: 0.89, b: 0.905, small: false },
  { id: "veil", text: "Veil engine: detects the stop", a: 0.82, b: 0.85, small: false },
  { id: "coords", text: "28.1042 N, 76.9871 E · 92 km/h · north", a: 0.68, b: 0.72, small: true },
  { id: "crash", text: "Crash. Cars stopped ahead", a: 0.66, b: 0.72, small: false },
  { id: "towerA", text: "Cell tower", a: 0.66, b: 0.72, small: false },
  { id: "towerB", text: "Same position again and again · 0 km/h", a: 0.82, b: 0.86, small: true },
];

export default function Story() {
  const canvasWrap = useRef<HTMLDivElement>(null);
  const intro = useRef<HTMLDivElement>(null);
  const hint = useRef<HTMLDivElement>(null);
  const cover = useRef<HTMLDivElement>(null);
  const readout = useRef<HTMLDivElement>(null);
  const readoutNum = useRef<HTMLSpanElement>(null);
  const sys = useRef<HTMLDivElement>(null);
  const sysCount = useRef<HTMLSpanElement>(null);
  const sysVerdict = useRef<HTMLParagraphElement>(null);
  const phone = useRef<HTMLDivElement>(null);
  const labelEls = useRef<Record<string, HTMLDivElement | null>>({});
  const track = useRef<HTMLDivElement>(null);
  const [sound, setSound] = useState(false);

  useEffect(() => {
    const lenis = new Lenis({ lerp: 0.085, wheelMultiplier: 0.9 });
    let raf = 0;
    let lastY = 0;
    let speed = 0;
    let chimed = false;

    const loop = (t: number) => {
      lenis.raf(t);
      const max = document.documentElement.scrollHeight - window.innerHeight;
      // the story starts where its track starts: the first screen above it scrolls away like a curtain
      const start = track.current ? track.current.getBoundingClientRect().top + window.scrollY : 0;
      story.target = max > start ? clamp01((lenis.scroll - start) / (max - start)) : 0;

      // scroll speed drives the road sound
      const dy = Math.abs(lenis.scroll - lastY);
      lastY = lenis.scroll;
      speed += (clamp01(dy / 60) - speed) * 0.1;
      setSpeed(speed);

      const p = story.p;
      // the question fades and the blur lifts as the camera pushes in
      const text = 1 - smooth(0.0, 0.09, p);
      if (intro.current) {
        intro.current.style.opacity = String(text);
        intro.current.style.transform = `translate3d(0, ${(1 - text) * -24}px, 0)`;
        intro.current.style.pointerEvents = text < 0.05 ? "none" : "auto";
      }
      if (hint.current) hint.current.style.opacity = String(1 - smooth(0.0, 0.04, p));
      const blur = (1 - smooth(0.0, 0.14, p)) * 14;
      if (canvasWrap.current) canvasWrap.current.style.filter = blur > 0.2 ? `blur(${blur.toFixed(2)}px)` : "none";
      // small visibility readout, appears once the drive begins
      if (readout.current && readoutNum.current) {
        readout.current.style.opacity = String(smooth(0.2, 0.28, p) * (1 - smooth(0.6, 0.66, p)));
        readoutNum.current.textContent = String(Math.round(visibilityAt(p) / 5) * 5);
      }
      LABELS.forEach((l) => {
        const el = labelEls.current[l.id];
        const pos = story.labels[l.id];
        if (!el || !pos) return;
        const vis = smooth(l.a, l.b, p) * (1 - smooth(0.96, 0.985, p)) * (pos.z < 1 ? 1 : 0);
        el.style.opacity = String(vis);
        el.style.transform = `translate3d(${(pos.x * window.innerWidth).toFixed(1)}px, ${(pos.y * window.innerHeight).toFixed(1)}px, 0) translate(-50%, -100%)`;
      });
      // detection board: counts cars that stopped, then names what happened
      if (sys.current) {
        const t = clamp01((p - 0.8) / 0.08);
        const show = smooth(0.79, 0.82, p) * (1 - smooth(0.96, 0.985, p));
        sys.current.style.opacity = String(show);
        sys.current.style.transform = `translate3d(${(1 - show) * -30}px,0,0)`;
        const n = Math.min(3, Math.floor(t * 3.2));
        if (sysCount.current) sysCount.current.textContent = String(n);
        sys.current.querySelectorAll<HTMLElement>("[data-cell]").forEach((el) => {
          const i = Number(el.dataset.cell);
          const red = i >= 9 && i <= 11 && i - 8 <= n;
          const amber = (i === 8 || i === 12) && n >= 1;
          el.className = red ? "cell red" : amber ? "cell amber" : "cell";
        });
        if (sysVerdict.current) {
          sysVerdict.current.textContent = n === 0 ? "No danger detected" : n < 3 ? "Advisory: traffic slowing ahead" : "Traffic has stopped. Warning the cars behind, 250 to 300 m or more before the queue.";
          sysVerdict.current.dataset.state = n === 3 ? "stop" : n > 0 ? "adv" : "ok";
        }
      }
      // phone alert with sound: the chime plays once, when it arrives
      if (phone.current) {
        const on = smooth(0.925, 0.945, p);
        phone.current.style.opacity = String(on);
        phone.current.style.transform = `translate3d(${(1 - on) * 40}px,0,0)`;
        if (p > 0.925 && !chimed) {
          chimed = true;
          chime();
          setTimeout(speakAlert, 900);
        }
        if (p < 0.9) chimed = false;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    const onReady = () => {
      if (cover.current) cover.current.classList.add("gone");
    };
    if (story.ready) onReady();
    story.listeners.add(onReady);

    return () => {
      cancelAnimationFrame(raf);
      lenis.destroy();
      story.listeners.delete(onReady);
    };
  }, []);

  return (
    <main>
      <div ref={canvasWrap} className="stage">
        <Scene />
      </div>

      <div ref={cover} className="cover" aria-hidden>
        <span>Fog is lifting</span>
      </div>

      <div ref={intro} className="intro">
        <h1 className="question">Have you ever driven in fog?</h1>
        <p className="by">By Dev Chalana</p>
        <button
          className="sound"
          onClick={async () => setSound(await toggleSound())}
          aria-pressed={sound}
        >
          {sound ? "Sound on. Tap to mute" : "Drive with sound"}
        </button>
      </div>

      <div ref={hint} className="hint" aria-hidden>
        <span>Scroll</span>
        <i />
      </div>

      <div ref={readout} className="readout" aria-live="off">
        Visibility <span ref={readoutNum}>110</span> m
      </div>

      {LABELS.map((l) => (
        <div key={l.id} ref={(el) => { labelEls.current[l.id] = el; }} className={l.small ? "tag3d tag3d-small" : "tag3d"} aria-hidden>
          {l.text}
        </div>
      ))}

      <div ref={sys} className="sys" aria-hidden>
        <p className="sys-title">Veil sees the traffic stop</p>
        <div className="cells">
          {Array.from({ length: 13 }, (_, i) => (
            <span key={i} data-cell={i} className="cell" />
          ))}
        </div>
        <p className="sys-count">
          <span ref={sysCount}>0</span> of 3 cars below 10 km/h within 10 s
        </p>
        <p ref={sysVerdict} className="sys-verdict" data-state="ok">
          No danger detected
        </p>
      </div>

      <div ref={phone} className="phone" role="status">
        <div className="phone-top">
          <span>Message</span>
          <span>now</span>
        </div>
        <p className="phone-title">Stopped traffic ahead</p>
        <p className="phone-body">This highway, northbound, about 300 m ahead. Slow down now.</p>
        <p className="phone-note">Simulated alert · telecom delivery is roadmap</p>
      </div>

      <p className="tag">Simulated demo</p>

      {/* scroll length: the whole story lives inside this height */}
      <div ref={track} id="story" style={{ height: `${TRACK_VH}vh` }} aria-hidden />
    </main>
  );
}
