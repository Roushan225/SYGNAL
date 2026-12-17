"use client";

import { navigateTo } from "@/lib/progress";

type CitationCard = {
  metric: string;
  label: string;
  explanation: string;
  context: string;
  source: string;
  published: string;
  href: string;
};

const EVIDENCE: CitationCard[] = [
  {
    metric: "34,262",
    label: "Road accidents in foggy or misty weather (2022)",
    explanation:
      "Official Ministry of Road Transport and Highways (MoRTH) count of road crashes occurring under foggy or misty visibility conditions — roughly 7.4% of India's 4,61,312 recorded road accidents that year (compared with 33,602 in 2019, 26,541 in 2020, and 28,934 in 2021).",
    context: "India · Annual national data (2019–2022)",
    source: "MoRTH / PIB Release PRID 2083424",
    published: "11 Dec 2024",
    href: "https://www.pib.gov.in/PressReleaseIframePage.aspx?PRID=2083424",
  },
  {
    metric: "No road system",
    label: "No active IMD road-fog warning network",
    explanation:
      "In a formal Parliamentary reply, the Government stated that the India Meteorological Department (IMD) had no plans to deploy an advanced fog warning system on roads. Current NHAI countermeasures rely on reflective tapes, cat's eyes, signage, patrols, and fixed Variable Message Signs.",
    context: "India · National Highways policy & response",
    source: "Ministry of Road Transport & Highways / PIB",
    published: "11 Dec 2024",
    href: "https://www.pib.gov.in/PressReleaseIframePage.aspx?PRID=2083424",
  },
  {
    metric: "Dec 2025",
    label: "Reported multi-vehicle expressway pile-ups",
    explanation:
      "Reported incidents on the Delhi–Mumbai Expressway (Nuh, Haryana, 15 Dec 2025) and Yamuna Expressway (Milestone 127, Mathura, 16 Dec 2025) involved buses, trucks, and cars colliding in near-zero pre-dawn fog. Early casualty and vehicle counts differed across initial news reports.",
    context: "NCR & Uttar Pradesh · Reported incidents",
    source: "Hindustan Times & The Indian Express",
    published: "15–16 Dec 2025",
    href: "https://indianexpress.com/article/cities/lucknow/four-killed-25-injured-in-massive-pile-up-on-yamuna-expressway-due-to-dense-fog-10422833/",
  },
];

export default function Problem() {
  return (
    <section id="problem" className="ed-section ed-paper" aria-labelledby="problem-heading">
      <div className="ed-wrap">
        <div className="ed-head">
          <div>
            <p className="ed-eyebrow">01 · The Problem</p>
            <h2 id="problem-heading" className="ed-title">
              By the time stopped cars appear in fog, braking distance is already gone.
            </h2>
          </div>
          <div className="ed-lead-col">
            <p className="ed-lead">
              When dense highway fog drops visibility to 30 metres or less, a vehicle that stops suddenly becomes invisible to traffic behind it. One rear-end impact stalls the lane, turning approaching cars into a chain-reaction pile-up.
            </p>
            <p className="ed-sublead">
              Existing safety measures—fog lamps, hazard lights, reflective barriers, and highway patrols—act locally at the vehicle or fixed roadside signs. They do not push an automatic, directional early warning upstream to drivers approaching 250–300 metres behind a growing queue.
            </p>
          </div>
        </div>

        {/* Visual representation: Fog visibility vs stopping physics */}
        <div className="prob-diagram" role="img" aria-label="Comparison showing 30 metre dense fog visibility versus approximately 88 metres required to react and brake from 90 km/h, and SYGNAL's 250 to 300 metre early warning zone.">
          <div className="prob-diagram-head">
            <h3>Visibility vs. stopping distance at highway speed (90 km/h)</h3>
            <span className="prob-diagram-badge">Physics illustration</span>
          </div>

          <div className="prob-bars">
            <div className="prob-row">
              <div className="prob-row-label">
                <strong>Dense fog sightline</strong>
                <span>30 m</span>
              </div>
              <div className="prob-track">
                <div className="prob-fill prob-fill-fog" style={{ width: "10%" }} />
              </div>
              <p className="prob-row-note">Driver sees stalled tail lights only inside 30 m.</p>
            </div>

            <div className="prob-row">
              <div className="prob-row-label">
                <strong>Total stopping distance (90 km/h)</strong>
                <span>~88 m</span>
              </div>
              <div className="prob-track">
                <div className="prob-fill prob-fill-react" style={{ width: "12.5%" }} title="Reaction distance (~37.5 m)" />
                <div className="prob-fill prob-fill-brake" style={{ width: "17%" }} title="Braking distance (~50.5 m)" />
              </div>
              <p className="prob-row-note">
                ~37.5 m perception-reaction (1.5 s) + ~50.5 m braking (~0.63 g). Exceeds 30 m sightline by ~58 m.
              </p>
            </div>

            <div className="prob-row">
              <div className="prob-row-label">
                <strong>SYGNAL target warning zone</strong>
                <span>250–300 m+</span>
              </div>
              <div className="prob-track">
                <div className="prob-fill prob-fill-sygnal" style={{ width: "92%" }} />
              </div>
              <p className="prob-row-note">
                Target advance alert ahead of the stopped queue tail so drivers decelerate before entering the blind zone.
              </p>
            </div>
          </div>

          <p className="prob-footnote">
            Note: Stopping distance is an illustrative calculation at 90 km/h (25 m/s) with a 1.5 s perception-reaction time; wet roads or heavy commercial vehicles require substantially more distance. The 250–300 m+ zone is SYGNAL&apos;s design target, shown in simulation above.
          </p>
        </div>

        {/* Verified statistics & reported context */}
        <div className="ed-grid-3">
          {EVIDENCE.map((item) => (
            <article key={item.label} className="ed-card">
              <p className="ed-metric">{item.metric}</p>
              <h3 className="ed-card-title">{item.label}</h3>
              <p className="ed-card-body">{item.explanation}</p>
              <dl className="ed-meta">
                <div>
                  <dt>Scope</dt>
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

        <div className="ed-bridge">
          <div>
            <p className="ed-bridge-kicker">The missing layer</p>
            <p className="ed-bridge-text">
              Drivers do not need another weather app—they need an automatic signal triggered the moment traffic collapses ahead.
            </p>
          </div>
          <button type="button" className="btn" onClick={() => navigateTo("#how")}>
            See how SYGNAL works
          </button>
        </div>
      </div>
    </section>
  );
}
