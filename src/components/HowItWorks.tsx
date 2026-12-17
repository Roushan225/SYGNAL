"use client";

import { useState } from "react";

type StatusKind = "implemented" | "simulated" | "planned";

type FlowStep = {
  step: string;
  title: string;
  summary: string;
  detail: string;
  status: StatusKind;
  statusLabel: string;
  layer: string;
};

const FLOW_STEPS: FlowStep[] = [
  {
    step: "01",
    title: "Foggy highway corridor",
    summary: "Traffic moves through shrinking visibility (110 m down to 30 m).",
    detail: "Simulated in the 3D scene using exponential fog density (1.73 / visibility) and lane-consistent traffic velocities.",
    status: "implemented",
    statusLabel: "Simulated in 3D demo",
    layer: "3D Simulation Layer",
  },
  {
    step: "02",
    title: "Sudden traffic stop",
    summary: "Vehicles ahead stop unexpectedly, creating a hidden queue.",
    detail: "Simulated crash cluster emits normalised telemetry shape: { id, position, speed, direction, timestamp }.",
    status: "simulated",
    statusLabel: "Simulated trigger",
    layer: "Event Source",
  },
  {
    step: "03",
    title: "Cell tower relay",
    summary: "Stopped and nearby vehicles transmit events via roadside cellular coverage.",
    detail: "In production, telemetry would ingest through AWS IoT Core into Amazon Kinesis; in this demo, signals animate to the fixed cell tower.",
    status: "planned",
    statusLabel: "Simulated · Planned AWS IoT + Kinesis",
    layer: "Ingestion",
  },
  {
    step: "04",
    title: "Central detection engine",
    summary: "SYGNAL aggregates speeds per road segment and carriageway direction.",
    detail: "Planned AWS Lambda + Amazon Location Service map-matching separates carriageway direction and assigns a confidence score so opposite lanes or service roads do not get false alerts.",
    status: "planned",
    statusLabel: "Planned AWS Lambda + Location",
    layer: "Processing",
  },
  {
    step: "05",
    title: "Threshold & state machine",
    summary: "Confirms a stop when 3 vehicles drop below 10 km/h within 10 s.",
    detail: "State transitions from Normal → Advisory → Stopped Traffic. Planned storage in Amazon DynamoDB with Amazon EventBridge triggers as the queue tail moves backward.",
    status: "implemented",
    statusLabel: "Board logic in demo · Planned DynamoDB",
    layer: "Decision",
  },
  {
    step: "06",
    title: "Upstream warning broadcast",
    summary: "Publishes an alert zone 250–300 m+ ahead of the stopped queue tail.",
    detail: "Designed around a pluggable telecom broadcast adapter so drivers receive alerts without installing an app. Marked explicitly as roadmap.",
    status: "planned",
    statusLabel: "Roadmap · Pluggable telecom adapter",
    layer: "Distribution",
  },
  {
    step: "07",
    title: "Driver receives early alert",
    summary: "Visual notice plus spoken English and Hindi alert lets drivers brake in time.",
    detail: "Implemented in demo with a neutral simulated alert card, WebAudio chime, and browser Web Speech voices (planned backend voice synthesis: Amazon Polly).",
    status: "implemented",
    statusLabel: "Demo UI + Audio · Planned Polly",
    layer: "Driver Experience",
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
    role: "Ingest normalised vehicle / probe telemetry events (id, position, speed, direction, timestamp).",
    status: "Planned (not yet deployed)",
    kind: "planned",
  },
  {
    service: "Amazon Kinesis",
    role: "Buffer and stream high-frequency highway corridor events in order.",
    status: "Planned (not yet deployed)",
    kind: "planned",
  },
  {
    service: "AWS Lambda",
    role: "Run speed-collapse detection, sliding-window thresholds, and queue-tail updates.",
    status: "Planned (threshold logic prototyped in demo UI)",
    kind: "planned",
  },
  {
    service: "Amazon Location Service",
    role: "Map-match events to carriageway direction with a confidence score to avoid cross-lane bleed.",
    status: "Planned (not yet deployed)",
    kind: "planned",
  },
  {
    service: "Amazon DynamoDB",
    role: "Store corridor segment state (Normal / Advisory / Stopped) and active queue tail bounds.",
    status: "Planned (not yet deployed)",
    kind: "planned",
  },
  {
    service: "Amazon EventBridge",
    role: "Emit state-change events when a stop is confirmed or the warning zone expands upstream.",
    status: "Planned (not yet deployed)",
    kind: "planned",
  },
  {
    service: "Amazon Polly",
    role: "Generate hands-free English and Hindi spoken alerts.",
    status: "Simulated in browser (Web Speech API) · Polly planned",
    kind: "simulated",
  },
  {
    service: "Telecom Alert Adapter",
    role: "Pluggable interface to cell-broadcast / carrier alert channels with no app required.",
    status: "Roadmap (visualised in 3D demo)",
    kind: "planned",
  },
];

export default function HowItWorks() {
  const [activeIdx, setActiveIdx] = useState(3);
  const active = FLOW_STEPS[activeIdx];

  return (
    <section id="how" className="ed-section ed-tone" aria-labelledby="how-heading">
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
              No live AWS backend is deployed in this repository yet, so no end-to-end latency or detection-accuracy figures are claimed. Real benchmarks will only be published after live cloud test runs.
            </p>
          </div>
        </div>

        {/* Legend */}
        <div className="how-legend" aria-label="Component status legend">
          <span className="status-pill status-implemented">Implemented in demo</span>
          <span className="status-pill status-simulated">Simulated scenario</span>
          <span className="status-pill status-planned">Planned AWS / Roadmap</span>
        </div>

        {/* Connected 7-step flow diagram */}
        <div className="how-flow" role="list" aria-label="SYGNAL 7-step system architecture flow">
          {FLOW_STEPS.map((item, idx) => {
            const isSelected = idx === activeIdx;
            return (
              <button
                key={item.step}
                type="button"
                role="listitem"
                onClick={() => setActiveIdx(idx)}
                aria-pressed={isSelected}
                className={`how-node ${isSelected ? "is-active" : ""}`}
              >
                <div className="how-node-top">
                  <span className="how-step-num">{item.step}</span>
                  <span className={`how-dot status-${item.status}`} aria-hidden />
                </div>
                <span className="how-node-layer">{item.layer}</span>
                <strong className="how-node-title">{item.title}</strong>
                <span className="how-node-summary">{item.summary}</span>
                {idx < FLOW_STEPS.length - 1 && (
                  <span className="how-connector" aria-hidden>
                    <svg viewBox="0 0 24 12" width="24" height="12">
                      <line x1="0" y1="6" x2="20" y2="6" stroke="currentColor" strokeWidth="1.5" strokeDasharray="3 3" className="how-dash" />
                      <path d="M16 2l5 4-5 4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Selected node inspector */}
        <div className="how-inspector" aria-live="polite">
          <div className="how-inspector-head">
            <div>
              <span className="how-inspector-step">Step {active.step} · {active.layer}</span>
              <h3>{active.title}</h3>
            </div>
            <span className={`status-pill status-${active.status}`}>{active.statusLabel}</span>
          </div>
          <p>{active.detail}</p>
        </div>

        {/* Proposed AWS Architecture breakdown */}
        <div className="how-aws-box">
          <div className="how-aws-head">
            <div>
              <h3>Proposed AWS &amp; Delivery Architecture</h3>
              <p>
                Target services for production ingestion, carriageway map-matching, state tracking, and bilingual voice generation. Service availability in <code>ap-south-1</code> / <code>ap-south-2</code> and end-to-end timings remain to be verified on live AWS runs.
              </p>
            </div>
            <span className="prob-diagram-badge how-badge-light">Architecture blueprint · Not yet deployed</span>
          </div>

          <div className="how-aws-grid">
            {AWS_SERVICES.map((svc) => (
              <div key={svc.service} className="how-aws-item">
                <div className="how-aws-item-head">
                  <strong>{svc.service}</strong>
                  <span className={`status-pill status-${svc.kind}`}>{svc.kind === "simulated" ? "Simulated" : "Planned"}</span>
                </div>
                <p>{svc.role}</p>
                <span className="how-aws-status">{svc.status}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
