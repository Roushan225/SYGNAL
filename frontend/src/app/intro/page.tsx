"use client";

import { useEffect, useState } from "react";
import { TEAM_MEMBERS } from "@/data/team";
import "./intro.css";

const DEMO = "/fog-test/setup";
// a full load, so the browser cross-fades the two pages (see globals.css)
let leaving = false;
function go(to: string) {
  if (leaving) return;
  leaving = true;
  window.location.assign(to);
}

// each letter is drawn stroke by stroke, so the name is seen being written
const LETTERS = [
  "M56 18C48 0 8 2 8 27C8 53 56 45 56 73C56 99 14 102 6 82",
  "M4 6L32 50L60 6M32 50V94",
  "M58 22C50 -1 6 2 6 50C6 101 59 101 59 68V55H35",
  "M8 94V6L56 94V6",
  "M3 94L32 6L61 94M14 63H50",
  "M10 6V93H55",
];

/** The title page that opens the video. Scroll, Enter, Space or a click fades into the demo; H opens the homepage; R replays. */
export default function IntroPage() {
  const [take, setTake] = useState(0);

  useEffect(() => {
    let touchY = 0;
    leaving = false;
    const onKey = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if (key === "r") return setTake((n) => n + 1);
      if (key === "h") return go("/");
      if (["enter", " ", "arrowright", "arrowdown", "pagedown"].includes(key)) {
        e.preventDefault();
        go(DEMO);
      }
    };
    // a real scroll, not a trackpad twitch
    const onWheel = (e: WheelEvent) => {
      if (e.deltaY > 30) go(DEMO);
    };
    const onTouchStart = (e: TouchEvent) => (touchY = e.touches[0].clientY);
    const onTouchMove = (e: TouchEvent) => {
      if (touchY - e.touches[0].clientY > 60) go(DEMO);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("wheel", onWheel, { passive: true });
    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchmove", onTouchMove, { passive: true });
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchmove", onTouchMove);
    };
  }, []);

  return (
    <main key={take} className="in" onClick={() => go(DEMO)}>
      <h1 className="in-name" aria-label="SYGNAL">
        <svg viewBox="-10 -12 524 124" aria-hidden="true">
          {LETTERS.map((d, i) => (
            <path key={i} d={d} pathLength={1} transform={`translate(${i * 88} 0)`} style={{ animationDelay: `${0.5 + i * 0.34}s` }} />
          ))}
        </svg>
        <span className="in-dot" aria-hidden="true" />
      </h1>
      <p className="in-line">Warn the cars behind.</p>
      <div className="in-aws">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/aws/aws-logo.svg" alt="AWS" />
        <p className="in-hello">
          {["Hello,", "AWS", "team."].map((word, i) => (
            <span key={word} className={word === "AWS" ? "in-orange" : undefined} style={{ animationDelay: `${3.5 + i * 0.18}s` }}>
              {word}
            </span>
          ))}
        </p>
      </div>
      <ul className="in-team">
        {TEAM_MEMBERS.map((m, i) => (
          <li key={m.name} className={m.role.includes("AWS") ? "in-onaws" : undefined} style={{ animationDelay: `${4.2 + i * 0.2}s` }}>
            <strong>{m.name}</strong>
            <span>{m.role}</span>
          </li>
        ))}
      </ul>
      <p className="in-event">WeMakeDevs × AWS Winter Hacks</p>
    </main>
  );
}
