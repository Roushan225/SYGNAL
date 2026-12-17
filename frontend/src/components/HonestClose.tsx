export default function HonestClose() {
  return (
    <section id="status" className="ed-section status-section" aria-labelledby="status-heading">
      <div className="ed-wrap">
        <div className="ed-head">
          <div>
            <p className="ed-eyebrow">05 · Project Status &amp; Transparency</p>
            <h2 id="status-heading" className="ed-title">
              An honest boundary between prototype and production.
            </h2>
          </div>
          <div className="ed-lead-col">
            <p className="ed-lead">
              SYGNAL is an early-stage hackathon prototype. Every demonstration on this page is labelled simulated so reviewers and drivers can evaluate the architecture transparently.
            </p>
            <p className="ed-sublead">
              No live highway sensor feeds, production AWS pipelines, or carrier broadcast channels are active today.
            </p>
          </div>
        </div>

        <div className="status-ledger">
          <article className="status-col status-col-verified">
            <div className="status-col-head">
              <span className="how-pill pill-implemented">Verified</span>
              <h3>What works now</h3>
            </div>
            <ul>
              <li>Editorial landing hero with GSAP road sequence and accessible desktop/mobile navigation.</li>
              <li>Scaled highway stopping-distance physics explorer and cited MoRTH / PIB evidence breakdown.</li>
              <li>Scroll-driven 3D highway simulation in Three.js with progressive fog density (110 m down to 30 m) and top-view transition.</li>
              <li>Deterministic detection board threshold logic (3 cars below 10 km/h) and interactive 7-step architecture console.</li>
              <li>Browser WebAudio engine/road noise, alert chime, and bilingual English/Hindi spoken alert when enabled.</li>
            </ul>
          </article>

          <article className="status-col status-col-simulated">
            <div className="status-col-head">
              <span className="how-pill pill-simulated">Disclosed</span>
              <h3>What is simulated</h3>
            </div>
            <ul>
              <li>All vehicle positions, speeds, fog visibility steps, and the 6-vehicle crash cluster (compressed closer than 500 m to stay framed).</li>
              <li>Vehicle-to-tower reporting lines, tower-to-SYGNAL data centre transmission, and outgoing warning lines.</li>
              <li>The detection board telemetry counters and the right-hand phone notification (explicitly marked &ldquo;Simulated alert&rdquo;).</li>
              <li>Spoken English and Hindi voice alerts generated via the browser&apos;s Web Speech API instead of server-side synthesis.</li>
            </ul>
          </article>

          <article className="status-col status-col-roadmap">
            <div className="status-col-head">
              <span className="how-pill pill-planned">Roadmap</span>
              <h3>What comes next</h3>
            </div>
            <ul>
              <li>Deploy the live telemetry ingestion and speed-collapse detector on AWS inside <code>backend/</code> (IoT Core, Kinesis, Lambda, DynamoDB, EventBridge).</li>
              <li>Add carriageway map-matching and confidence scoring in Amazon Location Service to prevent cross-lane or service-road bleed.</li>
              <li>Test growing queue-tail scenarios (approaching vehicles at 100–120 km/h) and measure real cloud latency in <code>ap-south-1</code> / <code>ap-south-2</code>.</li>
              <li>Integrate Amazon Polly voice synthesis and a pluggable telecom cell-broadcast adapter for zero-app field trials.</li>
            </ul>
          </article>
        </div>
      </div>
    </section>
  );
}
