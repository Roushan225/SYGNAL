"use client";

import { useEffect, useRef, type ReactNode } from "react";
import "./system.css";

type Stage = {
  key: string;
  title: string;
  text: ReactNode;
  inLabel: string;
  outLabel: string;
  tech: string;
  app: string;
  scene: ReactNode;
};

const CAR = "M2 6 Q2 2 7 2 H25 Q30 2 32 6 L36 8 Q38 9 38 12 V16 H2 Z";

function Car({ x, y, cls = "", fill = "#f7f5f1" }: { x: number; y: number; cls?: string; fill?: string }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <g className={cls}>
        <path d={CAR} fill={fill} />
        <rect x="9" y="4" width="14" height="5" rx="1.5" fill="#15120f" opacity="0.55" />
        <circle cx="10" cy="17" r="3" fill="#15120f" />
        <circle cx="30" cy="17" r="3" fill="#15120f" />
      </g>
    </g>
  );
}

const STAGES: Stage[] = [
  {
    key: "report",
    title: "Cars report where they are.",
    text: (
      <>
        Phones, fleets or telecom data all feed the same door. Each one becomes one simple record, over and over:{" "}
        <code>{"{ anonymous id, position, speed, direction, time }"}</code> The ids are anonymous, change often and are deleted after minutes.
      </>
    ),
    inLabel: "The location a phone or a fleet already shares",
    outLabel: "A stream of anonymous readings per car",
    tech: "Phones, fleet data or a telecom feed",
    app: "No app needed. Phones already share their location with the network. A phone app is only one optional source.",
    scene: (
      <svg viewBox="0 0 360 210" role="img" aria-label="Cars on a highway. Moving cars send out signals; two stopped cars blink their hazard lights.">
        <rect x="0" y="62" width="360" height="104" fill="#26211d" />
        <path d="M0 114 H360" stroke="#f7f5f1" strokeOpacity="0.35" strokeWidth="2" strokeDasharray="14 12" />
        <g className="sd-drive sd-d1"><Car x={0} y={74} />
          <g className="sd-ping"><circle cx="20" cy="82" r="6" fill="none" stroke="#e10600" strokeWidth="2.5" /></g>
        </g>
        <g className="sd-drive sd-d2"><Car x={0} y={128} />
          <g className="sd-ping sd-ping2"><circle cx="20" cy="136" r="6" fill="none" stroke="#e10600" strokeWidth="2.5" /></g>
        </g>
        <Car x={236} y={74} fill="#e10600" />
        <Car x={284} y={74} fill="#e10600" />
        <rect className="sd-haz" x="238" y="88" width="7" height="4" rx="2" fill="#fff" />
        <rect className="sd-haz" x="286" y="88" width="7" height="4" rx="2" fill="#fff" />
        <rect className="sd-haz" x="266" y="88" width="7" height="4" rx="2" fill="#fff" />
        <text x="236" y="56" fill="#f7f5f1" fontSize="13" fontWeight="600">Stopped in fog</text>
        <text x="14" y="190" fill="#f7f5f1" fontSize="13" fillOpacity="0.8">Each phone keeps reporting its position</text>
      </svg>
    ),
  },
  {
    key: "stream",
    title: "Receive it and keep it flowing.",
    text: "The readings arrive securely from many cars at once and join one continuous stream, so several rules can read the same flow without getting in each other's way.",
    inLabel: "Readings from many cars at once",
    outLabel: "One continuous stream of readings",
    tech: "AWS IoT Core to receive, Amazon Kinesis Data Streams to hold the flow",
    app: "No app needed. It all happens in the cloud.",
    scene: (
      <svg viewBox="0 0 360 210" role="img" aria-label="Small signals travel from cars to a cell tower, then on to the cloud.">
        <g className="sd-pkts">
          <circle className="sd-pk sd-pk1" cx="20" cy="150" r="5" fill="#e10600" />
          <circle className="sd-pk sd-pk2" cx="20" cy="150" r="5" fill="#f7f5f1" />
          <circle className="sd-pk sd-pk3" cx="20" cy="150" r="5" fill="#e10600" />
        </g>
        <path d="M20 150 L186 150" stroke="#f7f5f1" strokeOpacity="0.28" strokeWidth="3" strokeLinecap="round" strokeDasharray="2 10" />
        <g>
          <path d="M200 176 L214 56 L228 176 M205 130 H223 M208 96 H220 M200 176 H228" fill="none" stroke="#f7f5f1" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="214" cy="48" r="7" fill="#e10600" />
          <circle className="sd-wave" cx="214" cy="48" r="10" fill="none" stroke="#e10600" strokeWidth="2.5" />
          <circle className="sd-wave sd-wave2" cx="214" cy="48" r="10" fill="none" stroke="#e10600" strokeWidth="2.5" />
        </g>
        <path d="M232 56 C270 40 292 40 318 60" fill="none" stroke="#e10600" strokeWidth="3" strokeLinecap="round" strokeDasharray="3 9" className="sd-flow" />
        <path d="M312 74 q-10 0 -10 -10 q0 -9 9 -10 q3 -11 15 -10 q12 0 14 11 q9 1 9 10 q0 9 -9 9 Z" fill="#f7f5f1" />
        <text x="288" y="102" fill="#f7f5f1" fontSize="13" fontWeight="600">Cloud</text>
        <text x="14" y="190" fill="#f7f5f1" fontSize="13" fillOpacity="0.8">Phones report, the tower relays</text>
      </svg>
    ),
  },
  {
    key: "pieces",
    title: "The road is cut into pieces.",
    text: "A highway is a line, so we cut it like a line: pieces of about 100 m, each direction on its own. Hexagon grids would mix both carriageways and the service road, and a jam on one side could look like a crash on the other.",
    inLabel: "A position and a direction",
    outLabel: "The right road piece, the right way",
    tech: "Road pieces named by road, direction and distance marker; Amazon Location Service",
    app: "No app needed. The piece is worked out from the reading.",
    scene: (
      <svg viewBox="0 0 360 210" role="img" aria-label="A highway cut into road pieces of about 100 metres. Each direction has its own pieces.">
        <text x="12" y="34" fill="#f7f5f1" fontSize="13" fontWeight="600">East, our direction</text>
        {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
          <rect key={i} className={`sd-piece sd-pc${i}`} x={10 + i * 43} y="44" width="39" height="38" rx="5" fill="#f7f5f1" />
        ))}
        <path d="M10 96 H49 M10 90 V102 M49 90 V102" stroke="#e10600" strokeWidth="2.5" strokeLinecap="round" fill="none" />
        <text x="58" y="101" fill="#ff8a7f" fontSize="12" fontWeight="600">about 100 m</text>
        <text x="12" y="140" fill="#f7f5f1" fillOpacity="0.55" fontSize="13">West, separate pieces</text>
        {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
          <rect key={i} x={10 + i * 43} y="150" width="39" height="30" rx="5" fill="#f7f5f1" fillOpacity="0.16" />
        ))}
        <text x="14" y="200" fill="#f7f5f1" fontSize="12" fillOpacity="0.8">A crash lands on the right road, way and spot</text>
      </svg>
    ),
  },
  {
    key: "spot",
    title: "Watch the speed, piece by piece.",
    text: "Five signals: speed collapsing from fast to near zero within seconds, two or three cars agreeing, hard braking, a lone stopped car (warned with less confidence), and the queue tail, the first piece where speed has collapsed.",
    inLabel: "Speed in each piece, over time",
    outLabel: "Danger found, and where the queue ends",
    tech: "AWS Lambda running plain rules",
    app: "No app needed. Plain rules, no download.",
    scene: (
      <svg viewBox="0 0 360 210" role="img" aria-label="Speed per road piece: normal on the left, collapsing to near zero toward the queue tail on the right.">
        {[100, 98, 96, 90, 74, 52, 30, 10, 4, 3].map((h, i) => (
          <rect key={i} className={`sd-bar sd-b${i}`} x={14 + i * 34} y={150 - h * 1.05} width="28" height={h * 1.05} rx="4" fill={i < 4 ? "#f7f5f1" : i < 7 ? "#ff8a7f" : "#e10600"} />
        ))}
        <path d="M150 168 H252 M150 162 V174 M252 162 V174" stroke="#ff8a7f" strokeWidth="2.5" strokeLinecap="round" fill="none" />
        <text x="152" y="190" fill="#ff8a7f" fontSize="12" fontWeight="600">Warn these pieces</text>
        <text x="262" y="48" fill="#f7f5f1" fontSize="12" fontWeight="600">Queue tail</text>
        <path d="M276 54 V70" stroke="#f7f5f1" strokeWidth="2.5" strokeLinecap="round" />
        <text x="14" y="30" fill="#f7f5f1" fontSize="12" fillOpacity="0.8">Speed in each 100 m piece</text>
      </svg>
    ),
  },
  {
    key: "calm",
    title: "Warn clearly. Never cry wolf.",
    text: "Each piece moves from Clear to Suspect to Confirmed to Clearing. Several cars must agree first, an alert ends only after speeds stay normal, and if the data stops the alert times out. If the feed dies it shows no data, never all clear.",
    inLabel: "Detector results for each piece",
    outLabel: "A state, and one alert level: Advisory, Warning or Critical",
    tech: "Amazon DynamoDB keeps each piece's state; Amazon EventBridge announces danger confirmed or cleared",
    app: "No app needed. Runs in the cloud.",
    scene: (
      <svg viewBox="0 0 360 210" role="img" aria-label="Four states a road piece moves through: Clear, Suspect, Confirmed, Clearing. Then three alert levels.">
        {["Clear", "Suspect", "Confirmed", "Clearing"].map((t, i) => (
          <g key={t}>
            <rect className={`sd-pill sd-p${i}`} x={8 + i * 88} y="38" width="80" height="40" rx="20" />
            <text x={48 + i * 88} y="63" textAnchor="middle" fill="#15120f" fontSize="12" fontWeight="700">{t}</text>
          </g>
        ))}
        <path d="M88 58 H96 M176 58 H184 M264 58 H272" stroke="#f7f5f1" strokeWidth="3" strokeLinecap="round" />
        <text x="14" y="112" fill="#f7f5f1" fontSize="12" fillOpacity="0.8">Alert level</text>
        {["Advisory", "Warning", "Critical"].map((t, i) => (
          <g key={t}>
            <rect className={`sd-lv sd-l${i}`} x={14 + i * 112} y="124" width="104" height="34" rx="9" fill="#f7f5f1" />
            <text x={66 + i * 112} y="146" textAnchor="middle" fill="#15120f" fontSize="13" fontWeight="700">{t}</text>
          </g>
        ))}
        <text x="14" y="192" fill="#f7f5f1" fontSize="12" fillOpacity="0.8">Several cars agree first. Old alerts expire.</text>
      </svg>
    ),
  },
  {
    key: "reach",
    title: "Warn early enough to stop.",
    text: "The warning has to cover three things: the system's own delay, the driver's reaction and the braking distance. At 100 km/h that adds up to about 221 m, so we warn 250 to 300 m or more before the queue tail, and re-send as the tail moves back.",
    inLabel: "A confirmed stop and the queue tail",
    outLabel: "A warning zone, and the cars entering it",
    tech: "Amazon Location Service geofence, one per active danger. Assumes 3 s delay, 1.5 s reaction, 4 m/s2 braking.",
    app: "No app needed. The zone is on the map, not on the phone.",
    scene: (
      <svg viewBox="0 0 360 210" role="img" aria-label="Warning distance adds up: 83 metres of system delay, 42 metres of driver reaction and 96 metres of braking, about 221 metres, plus a safety margin, before the queue tail.">
        <rect className="sd-dist sd-da" x="12" y="70" width="104" height="38" rx="6" fill="#f7f5f1" />
        <rect className="sd-dist sd-db" x="120" y="70" width="52" height="38" rx="6" fill="#ff8a7f" />
        <rect className="sd-dist sd-dc" x="176" y="70" width="120" height="38" rx="6" fill="#e10600" />
        <text x="64" y="94" textAnchor="middle" fill="#15120f" fontSize="13" fontWeight="700">83 m</text>
        <text x="146" y="94" textAnchor="middle" fill="#15120f" fontSize="13" fontWeight="700">42 m</text>
        <text x="236" y="94" textAnchor="middle" fill="#fff" fontSize="13" fontWeight="700">96 m</text>
        <text x="64" y="128" textAnchor="middle" fill="#f7f5f1" fontSize="11">System delay</text>
        <text x="146" y="128" textAnchor="middle" fill="#f7f5f1" fontSize="11">Reaction</text>
        <text x="236" y="128" textAnchor="middle" fill="#f7f5f1" fontSize="11">Braking</text>
        <rect x="302" y="70" width="12" height="38" rx="3" fill="#f7f5f1" fillOpacity="0.25" />
        <g transform="translate(316 74)"><path d="M0 8 Q0 2 8 2 H20 Q26 2 28 8 V30 H0 Z" fill="#e10600" /></g>
        <text x="296" y="60" fill="#f7f5f1" fontSize="12" fontWeight="600">Queue tail</text>
        <text x="14" y="170" fill="#f7f5f1" fontSize="16" fontWeight="700">About 221 m, plus a margin</text>
        <text x="14" y="192" fill="#f7f5f1" fontSize="12" fillOpacity="0.8">At 100 km/h. We warn 250 to 300 m or more before.</text>
      </svg>
    ),
  },
  {
    key: "warn",
    title: "The cars behind get the alert.",
    text: "Cars entering the zone get a short alert in Hindi or English, early enough to brake. The detector does not care how it reaches the driver: it can be a voice alert, a message to a Maps app or a telecom alert.",
    inLabel: "Cars entering the warning zone",
    outLabel: "A voice alert in Hindi or English",
    tech: "Amazon Polly for the voice; a pluggable alert channel for later",
    app: "No app needed over a telecom alert. A phone app is the other way to receive it.",
    scene: (
      <svg viewBox="0 0 360 210" role="img" aria-label="A cell tower broadcasts to a phone 250 to 300 metres behind two stopped cars.">
        <rect x="0" y="86" width="360" height="86" fill="#26211d" />
        <Car x={12} y={104} fill="#e10600" />
        <Car x={56} y={104} fill="#e10600" />
        <rect className="sd-haz" x="14" y="118" width="7" height="4" rx="2" fill="#fff" />
        <rect className="sd-haz" x="58" y="118" width="7" height="4" rx="2" fill="#fff" />
        <path d="M112 100 H122 V150 H112 M122 125 H134" fill="none" stroke="#f7f5f1" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        <text x="140" y="130" fill="#f7f5f1" fontSize="13" fontWeight="600">250 to 300 m</text>
        <g>
          <path d="M214 86 L224 18 L234 86 M217 58 H231 M219 36 H229" fill="none" stroke="#f7f5f1" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="224" cy="14" r="6" fill="#e10600" />
          <circle className="sd-wave" cx="224" cy="14" r="9" fill="none" stroke="#e10600" strokeWidth="2.5" />
          <circle className="sd-wave sd-wave2" cx="224" cy="14" r="9" fill="none" stroke="#e10600" strokeWidth="2.5" />
        </g>
        <g className="sd-phone" transform="translate(286 104)">
          <rect x="0" y="0" width="56" height="86" rx="9" fill="#f7f5f1" />
          <rect x="6" y="10" width="44" height="26" rx="5" fill="#e10600" />
          <rect x="11" y="16" width="26" height="4" rx="2" fill="#fff" />
          <rect x="11" y="24" width="32" height="4" rx="2" fill="#fff" fillOpacity="0.7" />
          <rect x="6" y="44" width="44" height="6" rx="3" fill="#15120f" fillOpacity="0.15" />
          <rect x="6" y="56" width="30" height="6" rx="3" fill="#15120f" fillOpacity="0.15" />
        </g>
        <text x="14" y="198" fill="#f7f5f1" fontSize="13" fillOpacity="0.8">Everyone in the zone is warned</text>
      </svg>
    ),
  },
];

export default function SystemDesign() {
  const root = useRef<HTMLElement>(null);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const stages = Array.from(el.querySelectorAll<HTMLElement>(".sd-stage"));
    if (reduced) {
      stages.forEach((s) => s.classList.add("in", "live"));
      el.classList.add("in");
      return;
    }
    el.classList.add("js");
    const head = el.querySelector<HTMLElement>(".sd-head");
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          const t = e.target as HTMLElement;
          if (e.isIntersecting) {
            t.classList.add("in");
            t.classList.add("live");
          } else {
            t.classList.remove("live"); // idle loops sleep while off screen
          }
        });
      },
      { threshold: 0.25, rootMargin: "0px 0px -8% 0px" }
    );
    stages.forEach((s) => io.observe(s));
    if (head) io.observe(head);
    return () => io.disconnect();
  }, []);

  return (
    <section ref={root} className="sd" id="built" aria-labelledby="sd-title">
      <div className="sd-head">
        <h2 id="sd-title" className="sd-title">System design.</h2>
        <p className="sd-lede">
          How a stopped car in fog becomes a warning on the phone behind it. Seven stages, and not one of them needs an app on the driver&apos;s phone.
        </p>
      </div>

      <ol className="sd-flow-list">
        {STAGES.map((s) => (
          <li className="sd-stage" key={s.key}>
            <span className="sd-node" aria-hidden />
            <span className="sd-seg" aria-hidden><i /></span>
            <div className="sd-copy">
              <h3 className="sd-stage-title">{s.title}</h3>
              <p className="sd-text">{s.text}</p>
              <dl className="sd-facts">
                <div><dt>Comes in</dt><dd>{s.inLabel}</dd></div>
                <div><dt>Goes out</dt><dd>{s.outLabel}</dd></div>
                <div><dt>Built with</dt><dd>{s.tech}</dd></div>
                <div className="sd-app"><dt>App</dt><dd>{s.app}</dd></div>
              </dl>
            </div>
            <div className="sd-scene">{s.scene}</div>
          </li>
        ))}
      </ol>

    </section>
  );
}
