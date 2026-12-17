"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import Lenis from "lenis";
import { clamp01, smooth, story } from "@/lib/progress";
import { setSpeed, toggleSound } from "@/lib/audio";

const Scene = dynamic(() => import("./Scene"), { ssr: false });

const TRACK_VH = 600;

export default function Story() {
  const canvasWrap = useRef<HTMLDivElement>(null);
  const intro = useRef<HTMLDivElement>(null);
  const hint = useRef<HTMLDivElement>(null);
  const cover = useRef<HTMLDivElement>(null);
  const [sound, setSound] = useState(false);

  useEffect(() => {
    const lenis = new Lenis({ lerp: 0.085, wheelMultiplier: 0.9 });
    let raf = 0;
    let lastY = 0;
    let speed = 0;

    const loop = (t: number) => {
      lenis.raf(t);
      const max = document.documentElement.scrollHeight - window.innerHeight;
      story.target = max > 0 ? clamp01(lenis.scroll / max) : 0;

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

      <p className="tag">Simulated demo</p>

      {/* scroll length: the whole story lives inside this height */}
      <div style={{ height: `${TRACK_VH}vh` }} aria-hidden />
    </main>
  );
}
