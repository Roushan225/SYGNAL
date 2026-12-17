"use client";

import { useState } from "react";

type StatusKind = "implemented" | "simulated" | "planned";

type FlowStep = {
  step: string;
  layer: string;
  title: string;
  summary: string;
  explanation: string;
  status: StatusKind;
  statusLabel: string;
  technology: string;
  input: string;
  output: string;
  implementedNow: string;
  plannedNext: string;
};

const FLOW_STEPS: FlowStep[] = [
  {
    step: "01",
    layer: "3D Simulation Layer",
    title: "Foggy highway corridor",
    summary: "Traffic moves through progressively decreasing visibility.",
    explanation:
      "Vehicles travel along a multi-lane highway as early-morning fog thickens from 110 m down to 30 m visibility using exponential-squared fog attenuation.",
    status: "implemented",
    statusLabel: "Implemented in demo (simulated scene)",
    technology: "Three.js, React Three Fiber, FogExp2 (density 1.73 / visibility)",
    input: "Continuous scroll progress (story.p) mapped to travel distance & visibility stops",
    output: "Real-time 3D scene state, stepped fog density, and lane-consistent traffic",
    implementedNow: "Complete interactive 3D driving corridor with 6 traffic vehicles and stepped fog.",
    plannedNext: "Real corridor testing with live probe feeds instead of synthetic traffic velocities.",
  },
  {
    step: "02",
    layer: "Event Source",
    title: "Sudden traffic stop",
    summary: "A vehicle unexpectedly stops, creating a hidden queue.",
    explanation:
      "Ahead of the approaching car, vehicles collide or stall inside dense fog. Stopped vehicles expose hazard blinkers and emit a normalised telemetry payload.",
    status: "simulated",
    statusLabel: "Simulated scenario",
    technology: "Simulated 6-car crash cluster & normalised event schema",
    input: "Fixed world-space crash cluster triggered along the simulation timeline",
    output: "Normalised telemetry shape: { id, position, speed, direction, timestamp }",
    implementedNow: "Simulated crash cluster with hazard lights and fixed STOP_GAP (130 m) margin.",
    plannedNext: "Ingestion of live connected-vehicle or roadside telemetry into the event schema.",
  },
  {
    step: "03",
    layer: "Ingestion",
    title: "Cell tower relay",
    summary: "Vehicles transmit traffic events through roadside cellular coverage.",
    explanation:
      "Stopped and moving vehicles relay position, speed, and heading through roadside cellular towers toward the cloud ingestion layer.",
    status: "planned",
    statusLabel: "Planned AWS / Roadmap · Visualised in 3D",
    technology: "AWS IoT Core, Amazon Kinesis (simulated via 3D signal lines)",
    input: "Per-vehicle telemetry packets ({ id, position, speed, direction, timestamp })",
    output: "Ordered telemetry stream partitioned by highway corridor",
    implementedNow: "3D animated uplink lines from moving (amber) and stopped (red) cars to tower.",
    plannedNext: "Deploy AWS IoT Core MQTT/HTTPS ingestion and Amazon Kinesis Data Streams.",
  },
  {
    step: "04",
    layer: "Processing",
    title: "Central detection engine",
    summary: "SYGNAL aggregates vehicle speeds by road segment and carriageway direction.",
    explanation:
      "Incoming events are map-matched onto the highway geometry, separated by carriageway direction (northbound vs. southbound), and scored for directional confidence so opposite lanes or service roads do not get false alerts.",
    status: "planned",
    statusLabel: "Planned AWS / Roadmap",
    technology: "AWS Lambda, Amazon Location Service (map-matching & confidence scoring)",
    input: "Kinesis stream of raw GPS coordinates, speed, and bearing",
    output: "Direction-isolated road-segment speed aggregates with confidence score",
    implementedNow: "Tower-to-SYGNAL data centre routing visualised in the 3D top-view scene.",
    plannedNext: "Build Lambda stream processor with Amazon Location Service carriageway matching.",
  },
  {
    step: "05",
    layer: "Decision",
    title: "Threshold & state machine",
    summary: "The proposed rule evaluates stopped-traffic conditions.",
    explanation:
      "Each highway segment tracks a three-state machine (Normal → Advisory → Stopped Traffic). A stop alert triggers when 3 or more vehicles drop below 10 km/h within 10 seconds, tracking the queue tail as it moves backward.",
    status: "implemented",
    statusLabel: "Board logic in demo · Planned DynamoDB",
    technology: "Amazon DynamoDB, Amazon EventBridge (UI state board implemented in demo)",
    input: "Aggregated per-segment vehicle velocities within a 10 s sliding window",
    output: "Segment state transition & dynamic queue-tail bounding coordinates",
    implementedNow: "Deterministic 13-cell detection board transitioning 0 → 3 stopped vehicles.",
    plannedNext: "Persist corridor state in DynamoDB, emit EventBridge rules, and validate 100–120 km/h growing-queue scenarios.",
  },
  {
    step: "06",
    layer: "Distribution",
    title: "Upstream warning broadcast",
    summary: "An alert is intended to reach vehicles approaching the stopped queue.",
    explanation:
      "Once a stop is confirmed, SYGNAL defines a directional warning zone 250–300 m+ upstream of the queue tail and dispatches it through a pluggable telecom broadcast adapter—requiring no installed app.",
    status: "planned",
    statusLabel: "Planned AWS / Roadmap",
    technology: "Pluggable Telecom Cell-Broadcast Adapter (roadmap)",
    input: "Confirmed stopped-segment event + upstream 250–300 m+ corridor polygon",
    output: "Targeted area-broadcast trigger to cell sectors covering approaching lanes",
    implementedNow: "Visualised in 3D as outgoing signal waves and car arrival flashes.",
    plannedNext: "Implement pluggable telecom adapter and verify carrier/cell-broadcast integration.",
  },
  {
    step: "07",
    layer: "Driver Experience",
    title: "Driver receives early alert",
    summary: "Visual notice and proposed spoken language alerts.",
    explanation:
      "Approaching drivers receive an immediate, unmistakable notice before entering the fog-hidden tail, accompanied by an audible chime and hands-free spoken guidance in English and Hindi.",
    status: "implemented",
    statusLabel: "Implemented in demo (Simulated alert) · Planned Polly",
    technology: "Web Audio API chime + Web Speech API (planned backend: Amazon Polly)",
    input: "Upstream warning trigger when approaching vehicle enters the alert zone",
    output: "Neutral 'Simulated alert' notification + chime + English & Hindi spoken alert",
    implementedNow: "Phone alert overlay, 3-note chime, and English/Hindi speech synthesis in browser.",
    plannedNext: "Generate verified bilingual audio clips server-side via Amazon Polly.",
  },
];

const AWS_SERVICES: {
  service: string;
  role: string;
  status: string;
  kind: StatusKind;
}[] = [
  {
    service: "AWS IoT Core",
    role: "Ingest normalised vehicle telemetry ({ id, position, speed, direction, timestamp }).",
    status: "Planned (not yet deployed)",
    kind: "planned",
  },
  {
    service: "Amazon Kinesis",
    role: "Stream high-frequency highway corridor events in ordered partitions.",
    status: "Planned (not yet deployed)",
    kind: "planned",
  },
  {
    service: "AWS Lambda",
    role: "Evaluate sliding-window speed collapse and update upstream queue-tail bounds.",
    status: "Planned (threshold UI in demo)",
    kind: "planned",
  },
  {
    service: "Amazon Location Service",
    role: "Map-match GPS points to carriageway direction with confidence scoring.",
    status: "Planned (not yet deployed)",
    kind: "planned",
  },
  {
    service: "Amazon DynamoDB",
    role: "Store corridor segment state (Normal / Advisory / Stopped) and queue tail.",
    status: "Planned (not yet deployed)",
    kind: "planned",
  },
  {
    service: "Amazon EventBridge",
    role: "Publish state transitions when a stop confirms or the warning zone expands.",
    status: "Planned (not yet deployed)",
    kind: "planned",
  },
  {
    service: "Amazon Polly",
    role: "Synthesise hands-free English and Hindi spoken driver alerts.",
    status: "Simulated via Web Speech · Polly planned",
    kind: "simulated",
  },
  {
    service: "Telecom Alert Adapter",
    role: "Pluggable interface to cell-broadcast channels without a required driver app.",
    status: "Roadmap (visualised in 3D demo)",
    kind: "planned",
  },
];

function StepDiagram({ step }: { step: string }) {
  switch (step) {
    case "01":
      return (
        <svg viewBox="0 0 540 175" className="how-svg" role="img" aria-label="Highway fog gradient stepping from 110 m to 30 m visibility">
          <defs>
            <linearGradient id="s1fog" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#9fb4c9" stopOpacity="0.06" />
              <stop offset="55%" stopColor="#b9c3ca" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#b9c3ca" stopOpacity="0.48" />
            </linearGradient>
          </defs>
          <rect x="20" y="34" width="500" height="106" rx="10" fill="#0d1e36" stroke="rgba(164,190,228,0.18)" />
          <line x1="30" y1="70" x2="510" y2="70" stroke="rgba(255,255,255,0.14)" strokeDasharray="12 12" />
          <line x1="30" y1="104" x2="510" y2="104" stroke="rgba(255,255,255,0.14)" strokeDasharray="12 12" />
          <rect x="180" y="35" width="339" height="104" rx="8" fill="url(#s1fog)" />
          <rect x="52" y="79" width="32" height="16" rx="4" fill="#d9412b" />
          <rect x="128" y="45" width="30" height="15" rx="4" fill="#9fb2c8" />
          <rect x="210" y="114" width="30" height="15" rx="4" fill="#7f95ae" opacity="0.7" />
          <text x="52" y="22" fill="#8bb4ff" fontSize="11" fontWeight="600">110 m clear</text>
          <text x="235" y="22" fill="#cbd8e8" fontSize="11">60 m → 40 m</text>
          <text x="435" y="22" fill="#eef3f9" fontSize="11" fontWeight="600">30 m dense fog</text>
          <text x="270" y="160" textAnchor="middle" fill="#9cb0c9" fontSize="11">Exponential fog density: 1.73 / visibility</text>
        </svg>
      );
    case "02":
      return (
        <svg viewBox="0 0 540 175" className="how-svg" role="img" aria-label="Stopped traffic cluster emitting normalised event packet">
          <rect x="20" y="32" width="500" height="92" rx="10" fill="#0d1e36" stroke="rgba(164,190,228,0.18)" />
          <line x1="30" y1="78" x2="510" y2="78" stroke="rgba(255,255,255,0.12)" strokeDasharray="12 12" />
          {[
            [290, 48],
            [334, 86],
            [376, 52],
            [420, 82],
          ].map(([x, y], i) => (
            <g key={i} transform={`translate(${x}, ${y})`}>
              <rect width="30" height="16" rx="4" fill="#5e728a" stroke="#ef5b4f" strokeWidth="1.4" />
              <circle cx="3" cy="3" r="2.2" fill="#ffa51f" className="prob-hazard" />
              <circle cx="3" cy="13" r="2.2" fill="#ffa51f" className="prob-hazard" />
            </g>
          ))}
          <rect x="52" y="136" width="436" height="28" rx="6" fill="#091527" stroke="rgba(239,91,79,0.4)" />
          <text x="270" y="154" textAnchor="middle" fill="#ffb8b1" fontSize="11" fontFamily="monospace">
            event: {"{ id, position: [28.104, 76.987], speed: 0 km/h, dir: 'N', ts }"}
          </text>
        </svg>
      );
    case "03":
      return (
        <svg viewBox="0 0 540 175" className="how-svg" role="img" aria-label="Vehicles relaying telemetry through roadside cell tower to AWS IoT Core and Kinesis">
          <rect x="30" y="96" width="120" height="44" rx="8" fill="#0d1e36" stroke="rgba(234,179,73,0.45)" />
          <text x="90" y="116" textAnchor="middle" fill="#eef3f9" fontSize="11" fontWeight="600">Stopped &amp; moving</text>
          <text x="90" y="131" textAnchor="middle" fill="#eab349" fontSize="10.5">vehicles</text>
          <g transform="translate(270, 38)" stroke="#88b0ff" strokeWidth="2" fill="none">
            <path d="M0 0 L-16 60 M0 0 L16 60 M-9 30 L9 30 M-13 46 L13 46" />
            <circle cx="0" cy="-6" r="5" className="prob-rf-ring" />
          </g>
          <text x="270" y="116" textAnchor="middle" fill="#cbd8e8" fontSize="11" fontWeight="600">Roadside Cell Tower</text>
          <rect x="380" y="88" width="132" height="54" rx="8" fill="#0d1e36" stroke="rgba(58,118,255,0.5)" />
          <text x="446" y="111" textAnchor="middle" fill="#88b0ff" fontSize="11" fontWeight="600">IoT Core → Kinesis</text>
          <text x="446" y="128" textAnchor="middle" fill="#9cb0c9" fontSize="10">Planned ingestion</text>
          <path d="M152 108 Q205 64 256 44" fill="none" stroke="#eab349" strokeWidth="1.8" strokeDasharray="5 5" className="prob-signal-arc" />
          <path d="M286 44 Q336 62 378 104" fill="none" stroke="#6ea0ff" strokeWidth="2" strokeDasharray="5 5" className="prob-signal-arc" />
        </svg>
      );
    case "04":
      return (
        <svg viewBox="0 0 540 175" className="how-svg" role="img" aria-label="Central detection engine map-matching northbound and southbound carriageways with confidence scoring">
          {/* Separated carriageways */}
          <rect x="24" y="22" width="225" height="52" rx="8" fill="#0d1e36" stroke="rgba(58,118,255,0.45)" />
          <text x="36" y="42" fill="#88b0ff" fontSize="11" fontWeight="600">NORTHBOUND · SEGMENT 14N</text>
          <rect x="36" y="50" width="28" height="12" rx="3" fill="#ef5b4f" />
          <rect x="72" y="50" width="28" height="12" rx="3" fill="#ef5b4f" />
          <rect x="108" y="50" width="28" height="12" rx="3" fill="#ef5b4f" />
          <text x="150" y="60" fill="#ffb8b1" fontSize="10.5">0–6 km/h (Alert)</text>

          <rect x="24" y="96" width="225" height="52" rx="8" fill="#0d1e36" stroke="rgba(164,190,228,0.16)" />
          <text x="36" y="116" fill="#9cb0c9" fontSize="11" fontWeight="600">SOUTHBOUND · ISOLATED</text>
          <rect x="36" y="124" width="28" height="12" rx="3" fill="#34c785" />
          <rect x="96" y="124" width="28" height="12" rx="3" fill="#34c785" />
          <text x="140" y="134" fill="#a2f0cb" fontSize="10.5">88 km/h (Ignored)</text>

          {/* Engine & Confidence Box */}
          <path d="M250 48 L292 78" stroke="#6ea0ff" strokeWidth="1.8" strokeDasharray="4 4" className="prob-signal-arc" />
          <path d="M250 122 L292 94" stroke="#6e829c" strokeWidth="1.4" strokeDasharray="4 4" />
          <rect x="294" y="26" width="222" height="122" rx="10" fill="#091527" stroke="rgba(58,118,255,0.4)" />
          <text x="310" y="50" fill="#eef3f9" fontSize="12" fontWeight="600">Lambda + Location Service</text>
          <text x="310" y="72" fill="#9cb0c9" fontSize="11">Carriageway map-matching</text>
          <text x="310" y="92" fill="#9cb0c9" fontSize="11">Bearing filter prevents cross-lane bleed</text>
          <text x="310" y="116" fill="#88b0ff" fontSize="10.5" fontWeight="600">Directional confidence check</text>
          <rect x="310" y="125" width="188" height="8" rx="4" fill="rgba(255,255,255,0.1)" />
          <rect x="310" y="125" width="156" height="8" rx="4" fill="#3a76ff" />
        </svg>
      );
    case "05":
      return (
        <svg viewBox="0 0 540 175" className="how-svg" role="img" aria-label="Three-state machine transitioning from Normal to Advisory to Stopped Traffic">
          <rect x="22" y="42" width="140" height="72" rx="10" fill="#0d1e36" stroke="rgba(52,199,133,0.45)" />
          <text x="92" y="72" textAnchor="middle" fill="#a2f0cb" fontSize="12" fontWeight="600">NORMAL</text>
          <text x="92" y="92" textAnchor="middle" fill="#9cb0c9" fontSize="10.5">Free flow &gt; 40 km/h</text>

          <line x1="164" y1="78" x2="196" y2="78" stroke="#eab349" strokeWidth="2" strokeDasharray="4 4" className="prob-signal-arc" />

          <rect x="198" y="42" width="144" height="72" rx="10" fill="#0d1e36" stroke="rgba(234,179,73,0.55)" />
          <text x="270" y="72" textAnchor="middle" fill="#eab349" fontSize="12" fontWeight="600">ADVISORY</text>
          <text x="270" y="92" textAnchor="middle" fill="#cbd8e8" fontSize="10.5">1–2 cars slowing</text>

          <line x1="344" y1="78" x2="376" y2="78" stroke="#ef5b4f" strokeWidth="2" strokeDasharray="4 4" className="prob-signal-arc" />

          <rect x="378" y="42" width="140" height="72" rx="10" fill="#2c1218" stroke="#ef5b4f" strokeWidth="1.5" />
          <text x="448" y="72" textAnchor="middle" fill="#ffb8b1" fontSize="12" fontWeight="600">STOPPED</text>
          <text x="448" y="92" textAnchor="middle" fill="#ffd2ce" fontSize="10.5">3+ cars &lt; 10 km/h / 10 s</text>

          <text x="270" y="148" textAnchor="middle" fill="#9cb0c9" fontSize="11">
            Planned persistence: DynamoDB segment state + EventBridge tail-expansion triggers
          </text>
        </svg>
      );
    case "06":
      return (
        <svg viewBox="0 0 540 175" className="how-svg" role="img" aria-label="Upstream warning zone expanding 250 to 300+ metres behind the stopped queue">
          <rect x="20" y="48" width="500" height="72" rx="10" fill="#0d1e36" stroke="rgba(58,118,255,0.28)" />
          <rect x="24" y="50" width="350" height="68" rx="8" fill="rgba(58,118,255,0.16)" />
          <rect x="64" y="80" width="32" height="16" rx="4" fill="#ffffff" />
          <rect x="172" y="80" width="32" height="16" rx="4" fill="#cbd8e8" />
          <path d="M270 28 L195 78" stroke="#88b0ff" strokeWidth="1.8" strokeDasharray="5 5" className="prob-signal-arc" />
          <path d="M270 28 L96 78" stroke="#88b0ff" strokeWidth="1.8" strokeDasharray="5 5" className="prob-signal-arc" />
          <circle cx="270" cy="24" r="5" fill="#88b0ff" />
          <rect x="404" y="78" width="32" height="16" rx="4" fill="#5e728a" stroke="#ef5b4f" strokeWidth="1.4" />
          <rect x="444" y="60" width="30" height="15" rx="4" fill="#5e728a" stroke="#ef5b4f" strokeWidth="1.4" />
          <text x="440" y="110" textAnchor="middle" fill="#ffb8b1" fontSize="10.5">Queue tail</text>
          <text x="195" y="138" textAnchor="middle" fill="#88b0ff" fontSize="11.5" fontWeight="600">
            ← 250–300 m+ UPSTREAM WARNING CORRIDOR
          </text>
          <text x="270" y="160" textAnchor="middle" fill="#9cb0c9" fontSize="11">
            Pluggable Telecom Alert Adapter · No driver app required (Roadmap)
          </text>
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 540 175" className="how-svg" role="img" aria-label="Simulated driver phone alert with English and Hindi voice waveform">
          <rect x="34" y="22" width="268" height="130" rx="14" fill="#181b21" stroke="rgba(255,255,255,0.18)" />
          <text x="54" y="46" fill="#9cb0c9" fontSize="10.5">Message · now</text>
          <text x="54" y="72" fill="#ffffff" fontSize="14" fontWeight="600">Stopped traffic ahead</text>
          <text x="54" y="94" fill="#d2deec" fontSize="11">This highway, northbound, ~300 m</text>
          <text x="54" y="110" fill="#d2deec" fontSize="11">ahead. Slow down now.</text>
          <text x="54" y="136" fill="#88b0ff" fontSize="10">Simulated alert · telecom is roadmap</text>

          <rect x="324" y="22" width="184" height="130" rx="14" fill="#0d1e36" stroke="rgba(52,199,133,0.4)" />
          <text x="342" y="48" fill="#a2f0cb" fontSize="11" fontWeight="600">Spoken Alert (EN + HI)</text>
          {[14, 28, 42, 24, 38, 18, 34, 22, 30, 16].map((h, i) => (
            <rect
              key={i}
              x={344 + i * 14}
              y={86 - h / 2}
              width="7"
              height={h}
              rx="3.5"
              fill="#34c785"
              opacity={0.7 + (i % 3) * 0.1}
            />
          ))}
          <text x="342" y="124" fill="#cbd8e8" fontSize="10">Browser Web Speech (demo)</text>
          <text x="342" y="139" fill="#9cb0c9" fontSize="10">Planned: Amazon Polly</text>
        </svg>
      );
  }
}

export default function HowItWorks() {
  const [activeIdx, setActiveIdx] = useState(3);
  const active = FLOW_STEPS[activeIdx];

  return (
    <section id="how" className="how-section" aria-labelledby="how-heading">
      <div className="ed-wrap">
        <div className="ed-head">
          <div>
            <p className="ed-eyebrow">02 · How It Works</p>
            <h2 id="how-heading" className="ed-title">
              From sudden stop to upstream warning in seven connected steps.
            </h2>
          </div>
          <div className="ed-lead-col">
            <p className="ed-lead">
              SYGNAL separates what runs in today&apos;s interactive browser prototype from the proposed AWS cloud pipeline and telecom delivery roadmap.
            </p>
            <p className="ed-sublead">
              No live AWS backend is deployed in this repository yet, so no end-to-end latency or detection-accuracy figures are claimed. Real timings will only be published after live cloud test runs.
            </p>
          </div>
        </div>

        {/* Status Legend */}
        <div className="how-legend" aria-label="Implementation status legend">
          <span className="how-pill pill-implemented">Implemented in demo</span>
          <span className="how-pill pill-simulated">Simulated scenario</span>
          <span className="how-pill pill-planned">Planned AWS / Roadmap</span>
        </div>

        {/* Split Interactive Technical Console */}
        <div className="how-console">
          {/* Left: Connected 7-step vertical signal spine */}
          <div className="how-rail" role="group" aria-label="SYGNAL 7-step connected architecture">
            {FLOW_STEPS.map((item, idx) => {
              const isSelected = idx === activeIdx;
              return (
                <button
                  key={item.step}
                  type="button"
                  onClick={() => setActiveIdx(idx)}
                  aria-pressed={isSelected}
                  className={`how-rail-item ${isSelected ? "is-active" : ""}`}
                >
                  <div className="how-rail-marker" aria-hidden>
                    <span className={`how-rail-dot dot-${item.status}`} />
                    {idx < FLOW_STEPS.length - 1 && <span className="how-rail-line" />}
                  </div>
                  <div className="how-rail-body">
                    <div className="how-rail-meta">
                      <span className="how-rail-num">{item.step}</span>
                      <span className="how-rail-layer">{item.layer}</span>
                    </div>
                    <strong className="how-rail-title">{item.title}</strong>
                    <span className="how-rail-summary">{item.summary}</span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right: Interactive Detail & Custom SVG Schematic Console */}
          <div className="how-detail" aria-live="polite">
            <div className="how-detail-top">
              <div>
                <span className="how-detail-kicker">
                  Step {active.step} · {active.layer}
                </span>
                <h3 className="how-detail-title">{active.title}</h3>
              </div>
              <div className="how-detail-controls">
                <span className={`how-pill pill-${active.status}`}>{active.statusLabel}</span>
                <div className="how-step-nav">
                  <button
                    type="button"
                    className="how-nav-btn"
                    onClick={() => setActiveIdx((i) => Math.max(0, i - 1))}
                    disabled={activeIdx === 0}
                    aria-label="Previous step"
                  >
                    ←
                  </button>
                  <button
                    type="button"
                    className="how-nav-btn"
                    onClick={() => setActiveIdx((i) => Math.min(FLOW_STEPS.length - 1, i + 1))}
                    disabled={activeIdx === FLOW_STEPS.length - 1}
                    aria-label="Next step"
                  >
                    →
                  </button>
                </div>
              </div>
            </div>

            <p className="how-detail-desc">{active.explanation}</p>

            {/* Step-specific bespoke SVG technical diagram */}
            <div className="how-diagram-frame">
              <StepDiagram step={active.step} />
            </div>

            {/* Structured technical specification grid */}
            <dl className="how-spec-grid">
              <div className="how-spec-cell">
                <dt>Relevant technology</dt>
                <dd>{active.technology}</dd>
              </div>
              <div className="how-spec-cell">
                <dt>Input</dt>
                <dd>{active.input}</dd>
              </div>
              <div className="how-spec-cell">
                <dt>Output</dt>
                <dd>{active.output}</dd>
              </div>
              <div className="how-spec-cell">
                <dt>Implemented vs. Planned</dt>
                <dd>
                  <span className="how-spec-split">
                    <strong>Implemented:</strong> {active.implementedNow}
                  </span>
                  <span className="how-spec-split">
                    <strong>Planned:</strong> {active.plannedNext}
                  </span>
                </dd>
              </div>
            </dl>
          </div>
        </div>

        {/* Proposed AWS & Delivery Architecture Blueprint */}
        <div className="how-aws-blueprint">
          <div className="how-aws-head">
            <div>
              <h3>Proposed AWS &amp; Delivery Architecture</h3>
              <p>
                Target services for production ingestion, carriageway map-matching, state tracking, and bilingual voice synthesis. Availability in <code>ap-south-1</code> / <code>ap-south-2</code> and live timings remain to be verified.
              </p>
            </div>
            <span className="how-pill pill-planned">Architecture blueprint · Not yet deployed</span>
          </div>

          <div className="how-aws-grid">
            {AWS_SERVICES.map((svc) => (
              <div key={svc.service} className="how-aws-cell">
                <div className="how-aws-cell-top">
                  <strong>{svc.service}</strong>
                  <span className={`how-rail-dot dot-${svc.kind}`} title={svc.status} />
                </div>
                <p>{svc.role}</p>
                <span className="how-aws-cell-status">{svc.status}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
