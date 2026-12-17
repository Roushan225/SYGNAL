"use client";

import { useEffect, useRef, useState } from "react";
import { navigateTo } from "@/lib/progress";

type SpeedPreset = 80 | 90 | 110;

type CitationItem = {
  index: string;
  accent: "blue" | "slate" | "amber";
  metric: string;
  unit: string;
  label: string;
  explanation: string;
  context: string;
  source: string;
  published: string;
  href: string;
};

const EVIDENCE: CitationItem[] = [
  {
    index: "01 / NATIONAL DATA",
    accent: "blue",
    metric: "34,262",
    unit: "accidents in 2022",
    label: "Foggy or misty weather road crashes",
    explanation:
      "Official Ministry of Road Transport and Highways (MoRTH) count of road crashes occurring under foggy or misty visibility conditions — roughly 7.4% of India's 4,61,312 recorded road accidents that year (up from 26,541 in 2020 and 28,934 in 2021; 33,602 in 2019).",
    context: "India · Annual national data (2019–2022)",
    source: "MoRTH / PIB Release PRID 2083424",
    published: "11 Dec 2024",
    href: "https://www.pib.gov.in/PressReleaseIframePage.aspx?PRID=2083424",
  },
  {
    index: "02 / INFRASTRUCTURE GAP",
    accent: "slate",
    metric: "No network",
    unit: "per parliamentary reply",
    label: "No active IMD road-fog warning system",
    explanation:
      "In a formal Parliamentary reply, the Government stated that the India Meteorological Department (IMD) had no plans to deploy an advanced fog warning system on roads. Current NHAI countermeasures rely on reflective tapes, cat's eyes, signage, patrols, and fixed Variable Message Signs.",
    context: "India · National Highways policy & response",
    source: "Ministry of Road Transport & Highways / PIB",
    published: "11 Dec 2024",
    href: "https://www.pib.gov.in/PressReleaseIframePage.aspx?PRID=2083424",
  },
  {
    index: "03 / REPORTED INCIDENTS",
    accent: "amber",
    metric: "Dec 2025",
    unit: "expressway corridors",
    label: "Reported multi-vehicle dense-fog pile-ups",
    explanation:
      "Reported incidents on the Delhi–Mumbai Expressway (Nuh, Haryana, 15 Dec 2025) and Yamuna Expressway (Milestone 127, Mathura, 16 Dec 2025) involved buses, trucks, and cars colliding in near-zero pre-dawn fog. Early casualty and vehicle counts differed across initial news reports.",
    context: "NCR & Uttar Pradesh · Reported incidents",
    source: "Hindustan Times & The Indian Express",
    published: "15–16 Dec 2025",
    href: "https://indianexpress.com/article/cities/lucknow/four-killed-25-injured-in-massive-pile-up-on-yamuna-expressway-due-to-dense-fog-10422833/",
  },
];

const SPEEDS: SpeedPreset[] = [80, 90, 110];
const FOG_M = 30;
const REACTION_S = 1.5;
const DECEL_MS2 = 6.18; // ~0.63g dry/damp asphalt reference
const SCALE_MAX_M = 320;
const SYGNAL_TARGET_M = 280;

function computePhysics(kmh: SpeedPreset) {
  const ms = kmh / 3.6;
  const reactionM = ms * REACTION_S;
  const brakingM = (ms * ms) / (2 * DECEL_MS2);
  const totalM = reactionM + brakingM;
  const deficitM = Math.max(0, totalM - FOG_M);
  return {
    reactionM: Number(reactionM.toFixed(1)),
    brakingM: Number(brakingM.toFixed(1)),
    totalM: Math.round(totalM),
    deficitM: Math.round(deficitM),
  };
}

export default function Problem() {
  const [speed, setSpeed] = useState<SpeedPreset>(90);
  const [inView, setInView] = useState(false);
  const labRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = labRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) setInView(true);
      },
      { threshold: 0.2 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const phys = computePhysics(speed);
  // Map metres (0..320) to SVG X coordinates (70..890, span 820px)
  const toX = (m: number) => 70 + (Math.min(SCALE_MAX_M, Math.max(0, m)) / SCALE_MAX_M) * 820;

  const fogEndX = toX(FOG_M);
  const reactEndX = toX(phys.reactionM);
  const stopEndX = toX(phys.totalM);
  const sygnalQueueX = toX(SYGNAL_TARGET_M);
  const sygnalStopEndX = toX(phys.totalM + 12); // slight buffer after receiving alert at 0 m

  return (
    <section id="problem" className="prob-section" aria-labelledby="problem-heading">
      <div className="ed-wrap">
        {/* A. Opening composition */}
        <div className="prob-topbar">
          <p className="ed-eyebrow">01 · The Problem</p>
          <span className="prob-tag">Highway Corridor Physics &amp; Crash Evidence</span>
        </div>

        <div className="prob-opening">
          <h2 id="problem-heading" className="prob-headline">
            By the time stopped cars appear in fog, braking distance is already gone.
          </h2>
          <div className="prob-copy">
            <p className="ed-lead">
              When winter fog drops sightlines to 30 metres or less, a vehicle stopped ahead vanishes completely behind a wall of mist. One unexpected halt triggers a blind chain-reaction pile-up.
            </p>
            <p className="ed-sublead">
              Existing safety hardware—fog lamps, hazard flashers, retro-reflective tape, cat&apos;s eyes, and highway patrols—warns drivers only inside visual range or at fixed signboards. None of them push an automatic directional warning upstream to cars still 250–300 metres behind the queue.
            </p>
          </div>
        </div>

        {/* B. Automotive engineering stopping-distance schematic */}
        <div
          ref={labRef}
          className={`prob-lab ${inView ? "is-visible" : ""}`}
          aria-labelledby="physics-title"
        >
          <div className="prob-lab-head">
            <div>
              <span className="prob-lab-kicker">Kinematics Comparison · Scaled 0–320 m</span>
              <h3 id="physics-title">Dense fog sightline vs. stopping distance</h3>
            </div>
            <div className="prob-speed-group" role="group" aria-label="Select reference highway speed">
              {SPEEDS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setSpeed(s)}
                  aria-pressed={speed === s}
                  className={`prob-speed-btn ${speed === s ? "is-active" : ""}`}
                >
                  {s} km/h{s === 90 ? " · Ref" : ""}
                </button>
              ))}
            </div>
          </div>

          <div className="prob-svg-wrap">
            <svg
              viewBox="0 0 960 326"
              className="prob-svg"
              role="img"
              aria-label={`Scaled highway comparison at ${speed} km/h: dense fog sightline is 30 metres, while perception-reaction (${phys.reactionM} m) plus braking (${phys.brakingM} m) requires ${phys.totalM} metres, overshooting a stopped vehicle at 30 metres by ${phys.deficitM} metres. SYGNAL targets an early warning 250 to 300+ metres upstream.`}
            >
              <defs>
                <linearGradient id="fogWall" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="#9fb4c9" stopOpacity="0.06" />
                  <stop offset="35%" stopColor="#b9c3ca" stopOpacity="0.34" />
                  <stop offset="100%" stopColor="#b9c3ca" stopOpacity="0.14" />
                </linearGradient>
                <linearGradient id="sygnalZone" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="#3a76ff" stopOpacity="0.32" />
                  <stop offset="100%" stopColor="#3a76ff" stopOpacity="0.06" />
                </linearGradient>
              </defs>

              {/* Distance ruler ticks */}
              {[0, 30, 100, 200, 250, 300].map((m) => {
                const x = toX(m);
                return (
                  <g key={m}>
                    <line
                      x1={x}
                      y1="28"
                      x2={x}
                      y2="306"
                      stroke={m === 30 ? "#9fb4c9" : "rgba(164, 190, 228, 0.14)"}
                      strokeWidth={m === 30 ? "1.2" : "1"}
                      strokeDasharray={m === 0 ? undefined : "4 5"}
                    />
                    <text
                      x={x}
                      y="18"
                      textAnchor="middle"
                      fill={m === 30 ? "#d9e6f5" : "#829ab8"}
                      fontSize="11"
                      fontWeight={m === 30 || m === 250 ? "600" : "400"}
                    >
                      {m} m
                    </text>
                  </g>
                );
              })}

              {/* TRACK 1: WITHOUT SYGNAL */}
              <text x="70" y="54" fill="#d9e6f5" fontSize="12" fontWeight="600" letterSpacing="0.04em">
                WITHOUT EARLY WARNING · BLIND ENTRY
              </text>
              <rect x="70" y="64" width="820" height="72" rx="8" fill="#0d1e36" stroke="rgba(164, 190, 228, 0.16)" />
              {/* Lane center dashed markings */}
              <line x1="78" y1="100" x2="882" y2="100" stroke="rgba(255,255,255,0.12)" strokeWidth="1.5" strokeDasharray="14 14" />

              {/* 30m headlight visibility cone */}
              <polygon
                points={`94,100 ${fogEndX},74 ${fogEndX},126`}
                fill="rgba(255, 241, 214, 0.22)"
              />
              {/* Fog wall beyond 30m */}
              <rect x={fogEndX} y="65" width={890 - fogEndX} height="70" rx="6" fill="url(#fogWall)" />
              <text x={fogEndX + 10} y="79" fill="#cbd8e8" fontSize="10.5" fontWeight="500">
                30 m fog boundary
              </text>

              {/* Reaction + Braking bars along the road */}
              <rect
                x="70"
                y="112"
                width={Math.max(4, reactEndX - 70)}
                height="12"
                rx="3"
                fill="#eab349"
                className="prob-anim-bar"
              />
              <rect
                x={reactEndX}
                y="112"
                width={Math.max(4, stopEndX - reactEndX)}
                height="12"
                rx="3"
                fill="#ef5b4f"
                className="prob-anim-bar"
              />

              {/* Approaching car at 0 m */}
              <g transform="translate(64, 86)">
                <rect width="30" height="16" rx="4" fill="#ffffff" />
                <rect x="24" y="2" width="4" height="4" rx="1" fill="#ffe8b3" />
                <rect x="24" y="10" width="4" height="4" rx="1" fill="#ffe8b3" />
              </g>

              {/* Stopped traffic right past 30 m fog edge */}
              <g transform={`translate(${fogEndX + 6}, 85)`}>
                <rect width="30" height="16" rx="4" fill="#5e728a" stroke="#ef5b4f" strokeWidth="1.5" />
                <circle cx="3" cy="3" r="2.2" fill="#ffa51f" className="prob-hazard" />
                <circle cx="3" cy="13" r="2.2" fill="#ffa51f" className="prob-hazard" />
              </g>

              {/* Impact overshoot callout */}
              <line x1={stopEndX} y1="106" x2={stopEndX} y2="146" stroke="#ef5b4f" strokeWidth="1.5" />
              <rect x={stopEndX - 89} y="142" width="186" height="22" rx="4" fill="#3a161b" stroke="#ef5b4f" strokeWidth="1" />
              <text x={stopEndX + 4} y="157" textAnchor="middle" fill="#ffb8b1" fontSize="11" fontWeight="600">
                Stops at {phys.totalM} m (+{phys.deficitM} m past car)
              </text>

              {/* TRACK 2: WITH SYGNAL TARGET */}
              <text x="70" y="196" fill="#8bb4ff" fontSize="12" fontWeight="600" letterSpacing="0.04em">
                WITH SYGNAL TARGET · UPSTREAM ADVANCE WARNING (250–300 M+)
              </text>
              <rect x="70" y="212" width="820" height="72" rx="8" fill="#0b1d35" stroke="rgba(58, 118, 255, 0.3)" />
              <line x1="78" y1="248" x2="882" y2="248" stroke="rgba(255,255,255,0.12)" strokeWidth="1.5" strokeDasharray="14 14" />

              {/* Electric-blue warning zone from 0m to queue tail */}
              <rect x="70" y="213" width={sygnalQueueX - 70} height="70" rx="6" fill="url(#sygnalZone)" />

              {/* Cell tower relay placed clear of the title, arcing inside the lane corridor */}
              <g transform={`translate(${toX(185)}, 206)`} stroke="#8bb4ff" strokeWidth="1.5" fill="none">
                <path d="M0 0 L-7 22 M0 0 L7 22 M-4 12 L4 12" />
                <circle cx="0" cy="-2" r="4" className="prob-rf-ring" />
              </g>
              <path
                d={`M ${toX(185)} 206 Q ${(84 + toX(185)) / 2} 222 94 238`}
                fill="none"
                stroke="#6ea0ff"
                strokeWidth="1.6"
                strokeDasharray="5 5"
                className="prob-signal-arc"
              />

              {/* Controlled stopping envelope */}
              <rect
                x="70"
                y="260"
                width={Math.max(4, reactEndX - 70)}
                height="12"
                rx="3"
                fill="#eab349"
                className="prob-anim-bar"
              />
              <rect
                x={reactEndX}
                y="260"
                width={Math.max(4, sygnalStopEndX - reactEndX)}
                height="12"
                rx="3"
                fill="#34c785"
                className="prob-anim-bar"
              />

              {/* Approaching car at 0 m */}
              <g transform="translate(64, 234)">
                <rect width="30" height="16" rx="4" fill="#ffffff" />
                <rect x="0" y="2" width="4" height="4" rx="1" fill="#ef5b4f" />
                <rect x="0" y="10" width="4" height="4" rx="1" fill="#ef5b4f" />
              </g>

              {/* Safe deceleration marker */}
              <line x1={sygnalStopEndX} y1="254" x2={sygnalStopEndX} y2="292" stroke="#34c785" strokeWidth="1.5" />
              <rect x={sygnalStopEndX - 4} y="288" width="184" height="22" rx="4" fill="#0d2b22" stroke="#34c785" strokeWidth="1" />
              <text x={sygnalStopEndX + 88} y="303" textAnchor="middle" fill="#a2f0cb" fontSize="11" fontWeight="600">
                Slows early · {Math.max(0, SYGNAL_TARGET_M - phys.totalM)} m clear margin
              </text>

              {/* Stopped queue cluster ahead at ~280 m */}
              <g transform={`translate(${sygnalQueueX}, 233)`}>
                <rect width="30" height="16" rx="4" fill="#5e728a" stroke="#ef5b4f" strokeWidth="1.5" />
                <rect x="36" y="-6" width="28" height="15" rx="4" fill="#4f6177" stroke="#ef5b4f" strokeWidth="1.3" />
                <circle cx="3" cy="3" r="2.2" fill="#ffa51f" className="prob-hazard" />
                <circle cx="3" cy="13" r="2.2" fill="#ffa51f" className="prob-hazard" />
              </g>
              <text x={sygnalQueueX + 32} y="206" textAnchor="middle" fill="#cbd8e8" fontSize="10.5">
                Stopped queue
              </text>
            </svg>
          </div>

          {/* Numeric telemetry strip */}
          <div className="prob-telemetry">
            <div className="prob-stat">
              <span>Dense fog sightline</span>
              <strong>30 m</strong>
            </div>
            <div className="prob-stat">
              <span>Reaction (1.5 s at {speed} km/h)</span>
              <strong className="is-amber">{phys.reactionM} m</strong>
            </div>
            <div className="prob-stat">
              <span>Braking + total stopping</span>
              <strong className="is-crimson">~{phys.totalM} m</strong>
            </div>
            <div className="prob-stat">
              <span>SYGNAL target warning</span>
              <strong className="is-blue">250–300 m+</strong>
            </div>
          </div>

          <p className="prob-footnote">
            <strong>Assumptions &amp; honesty notice:</strong> Stopping distances are illustrative kinematic calculations ({speed} km/h = {(speed / 3.6).toFixed(1)} m/s, 1.5 s perception-reaction time, ~0.63 g deceleration on dry/damp asphalt). Wet winter pavement or heavy commercial trucks require substantially greater distance. The 250–300 m+ range is SYGNAL&apos;s design target shown in simulation, not a measured field deployment result.
          </p>
        </div>

        {/* C. Editorial Research Statistics Ledger */}
        <div className="prob-evidence-grid">
          {EVIDENCE.map((item) => (
            <article key={item.index} className={`prob-evidence-item accent-${item.accent}`}>
              <div className="prob-ev-top">
                <span className="prob-ev-index">{item.index}</span>
                <p className="prob-ev-metric">{item.metric}</p>
                <p className="prob-ev-unit">{item.unit}</p>
              </div>
              <h3 className="prob-ev-title">{item.label}</h3>
              <p className="prob-ev-body">{item.explanation}</p>
              <dl className="prob-ev-meta">
                <div>
                  <dt>Context</dt>
                  <dd>{item.context}</dd>
                </div>
                <div>
                  <dt>Published</dt>
                  <dd>{item.published}</dd>
                </div>
                <div>
                  <dt>Source</dt>
                  <dd>
                    <a href={item.href} target="_blank" rel="noopener noreferrer">
                      {item.source} ↗
                    </a>
                  </dd>
                </div>
              </dl>
            </article>
          ))}
        </div>
      </div>

      {/* D. Missing-layer conclusion + seamless mist transition into the 3D simulation */}
      <div className="prob-conclusion">
        <div className="ed-wrap prob-conclusion-inner">
          <div>
            <p className="prob-conclusion-kicker">The Missing Layer</p>
            <p className="prob-conclusion-quote">
              Drivers do not need another weather app. They need an automatic signal triggered the moment traffic collapses ahead.
            </p>
          </div>
          <button type="button" className="btn btn-lg prob-conclusion-cta" onClick={() => navigateTo("#story")}>
            Enter the 3D simulation
            <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden>
              <path d="M9 3v11M4.5 10L9 14.5 13.5 10" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>
      </div>
    </section>
  );
}
