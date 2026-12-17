"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import Lenis from "lenis";
import { clamp01, navigateTo, smooth, story, visibilityAt } from "@/lib/progress";
import { chime, setSpeed, speakAlert, toggleSound } from "@/lib/audio";

const Scene = dynamic(() => import("./Scene"), { ssr: false });

const TRACK_VH = 1500;

// text labels that follow things in the 3D scene: id, words, when they appear and fade
const LABELS = [
  { id: "hero", text: "You are here", a: 0.64, b: 0.7, small: false },
  { id: "bc", text: "Warning goes out to the cars behind. Telecom delivery is roadmap", a: 0.89, b: 0.905, small: false },
  { id: "sygnal", text: "SYGNAL engine: detects the stop", a: 0.82, b: 0.85, small: false },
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
  const replay = useRef<HTMLButtonElement>(null);
  const tag = useRef<HTMLParagraphElement>(null);
  const [sound, setSound] = useState(false);

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const lenis = new Lenis({ lerp: reduced ? 1 : 0.085, wheelMultiplier: 0.9 });
    story.scrollTo = (target) => {
      lenis.scrollTo(target, { duration: reduced ? 0 : 1.1 });
    };
    let raf = 0;
    let lastY = 0;
    let speed = 0;
    let chimed = false;
    let speakTimer: ReturnType<typeof setTimeout> | null = null;

    const loop = (t: number) => {
      lenis.raf(t);
      // the story runs strictly across the height of its track element
      const start = track.current ? track.current.getBoundingClientRect().top + window.scrollY : 0;
      const trackLen = track.current ? Math.max(1, track.current.offsetHeight - window.innerHeight) : 1;
      story.target = clamp01((lenis.scroll - start) / trackLen);

      const vh = window.innerHeight;
      const onStage = lenis.scroll >= start - vh && lenis.scroll <= start + trackLen + vh;
      const activeControl = lenis.scroll >= start - 40 && lenis.scroll <= start + trackLen + 40;
      if (canvasWrap.current) {
        canvasWrap.current.style.visibility = onStage ? "visible" : "hidden";
      }
      if (tag.current) {
        tag.current.style.visibility = onStage ? "visible" : "hidden";
      }

      // scroll speed drives the road sound
      const dy = Math.abs(lenis.scroll - lastY);
      lastY = lenis.scroll;
      speed += (clamp01(dy / 60) - speed) * 0.1;
      setSpeed(activeControl ? speed : 0);

      const p = story.p;
      // the question fades and the blur lifts as the camera pushes in
      const text = 1 - smooth(0.0, 0.09, p);
      if (intro.current) {
        intro.current.style.opacity = String(text);
        intro.current.style.transform = `translate3d(0, ${(1 - text) * -24}px, 0)`;
        intro.current.style.pointerEvents = activeControl && text >= 0.05 ? "auto" : "none";
        intro.current.style.visibility = onStage ? "visible" : "hidden";
      }
      if (hint.current) {
        hint.current.style.opacity = String(1 - smooth(0.0, 0.04, p));
        hint.current.style.visibility = onStage ? "visible" : "hidden";
      }
      const blur = (1 - smooth(0.0, 0.14, p)) * 14;
      if (canvasWrap.current) canvasWrap.current.style.filter = blur > 0.2 ? `blur(${blur.toFixed(2)}px)` : "none";
      // small visibility readout, appears once the drive begins
      if (readout.current && readoutNum.current) {
        readout.current.style.opacity = String(smooth(0.2, 0.28, p) * (1 - smooth(0.6, 0.66, p)));
        readout.current.style.visibility = onStage ? "visible" : "hidden";
        readoutNum.current.textContent = String(Math.round(visibilityAt(p) / 5) * 5);
      }
      const sysShow = onStage ? smooth(0.79, 0.82, p) * (1 - smooth(0.96, 0.985, p)) : 0;
      const phoneShow = onStage ? smooth(0.925, 0.945, p) : 0;
      const vw = window.innerWidth;
      const isNarrow = vw <= 800;
      const placed: { left: number; right: number; top: number; bottom: number }[] = [];
      LABELS.forEach((l) => {
        const el = labelEls.current[l.id];
        const pos = story.labels[l.id];
        if (!el || !pos) return;
        let vis = onStage ? smooth(l.a, l.b, p) * (1 - smooth(0.96, 0.985, p)) * (pos.z < 1 ? 1 : 0) : 0;
        // On narrow screens, replace "Cell tower" once the broadcast label takes the same tower spot
        if (isNarrow && l.id === "towerA") {
          vis *= 1 - smooth(0.88, 0.905, p);
        }
        el.style.opacity = String(vis);
        const halfW = el.offsetWidth / 2;
        const h = el.offsetHeight;
        const minX = Math.min(vw / 2, halfW + 12);
        const maxX = Math.max(vw / 2, vw - halfW - 12);
        const x = Math.min(maxX, Math.max(minX, pos.x * vw));
        const minY = (isNarrow && sysShow > 0.15 ? 294 : 12) + h;
        const maxY = isNarrow && phoneShow > 0.15 ? Math.max(minY, vh - 255) : vh - 12;
        let y = Math.min(maxY, Math.max(minY, pos.y * vh));

        if (isNarrow && vis > 0.05) {
          const left = x - halfW;
          const right = x + halfW;
          const pushDown = y - minY < maxY - y;
          for (let attempt = 0; attempt < 6; attempt++) {
            const top = y - h;
            const hit = placed.find(
              (b) => left < b.right + 6 && right > b.left - 6 && top < b.bottom + 6 && y > b.top - 6
            );
            if (!hit) break;
            if (pushDown) {
              const nextY = hit.bottom + h + 6;
              if (nextY <= maxY) y = nextY;
              else break;
            } else {
              const nextY = hit.top - 6;
              if (nextY >= minY) y = nextY;
              else break;
            }
          }
          placed.push({ left, right, top: y - h, bottom: y });
        }

        el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -100%)`;
      });
      // detection board: counts cars that stopped, then names what happened
      if (sys.current) {
        const sc = clamp01((p - 0.8) / 0.08);
        const show = sysShow;
        sys.current.style.opacity = String(show);
        sys.current.style.transform = `translate3d(${(1 - show) * -30}px,0,0)`;
        const n = Math.min(3, Math.floor(sc * 3.2));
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
        const on = onStage ? smooth(0.925, 0.945, p) : 0;
        phone.current.style.opacity = String(on);
        phone.current.style.transform = `translate3d(${(1 - on) * 40}px,0,0)`;
        phone.current.style.visibility = onStage ? "visible" : "hidden";
        if (p > 0.925 && !chimed && activeControl) {
          chimed = true;
          chime();
          if (speakTimer) clearTimeout(speakTimer);
          speakTimer = setTimeout(speakAlert, 900);
        }
        if (p < 0.9) {
          chimed = false;
          if (speakTimer) {
            clearTimeout(speakTimer);
            speakTimer = null;
          }
        }
      }
      if (replay.current) {
        const showReplay = activeControl ? smooth(0.955, 0.975, p) : 0;
        replay.current.style.opacity = String(showReplay);
        replay.current.style.pointerEvents = showReplay > 0.5 ? "auto" : "none";
        replay.current.style.visibility = onStage ? "visible" : "hidden";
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
      if (speakTimer) clearTimeout(speakTimer);
      lenis.destroy();
      story.scrollTo = null;
      story.listeners.delete(onReady);
    };
  }, []);

  return (
    <section className="story-section" aria-label="Interactive 3D highway fog simulation">
      <div ref={canvasWrap} className="stage">
        <Scene />
      </div>

      <div ref={cover} className="cover" aria-hidden>
        <span>Fog is lifting</span>
      </div>

      <div ref={intro} className="intro">
        <h2 className="question">Have you ever driven in fog?</h2>
        <p className="by">Technical Lead: Dev Chalana · SYGNAL</p>
        <button
          type="button"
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
        <p className="sys-title">SYGNAL sees the traffic stop</p>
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

      <button
        ref={replay}
        type="button"
        className="replay-btn"
        onClick={() => navigateTo("#story")}
      >
        Replay simulation
      </button>

      <p ref={tag} className="tag">Simulated demo</p>

      {/* scroll length: the whole story lives inside this height */}
      <div ref={track} id="story" style={{ height: `${TRACK_VH}vh` }} aria-hidden />
    </section>
  );
}
