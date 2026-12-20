"use client";

import { useEffect, useRef } from "react";
import "./aws.css";

const NODES = [
  { key: "src", name: "Phones in the cars", job: "Share their position, and get the alert back", logo: "" },
  { key: "iot", name: "AWS IoT Core", job: "Receives readings from many cars, securely", logo: "/aws/iot-core.svg", planned: true },
  { key: "kin", name: "Amazon Kinesis", job: "Holds the continuous flow of readings", logo: "/aws/kinesis.svg", planned: true },
  { key: "lam", name: "AWS Lambda", job: "Runs the detection rules on every batch", logo: "/aws/lambda.svg" },
  { key: "ddb", name: "Amazon DynamoDB", job: "Remembers the state of every road piece", logo: "/aws/dynamodb.svg" },
  { key: "evb", name: "Amazon EventBridge", job: "Announces danger confirmed or cleared", logo: "/aws/eventbridge.svg", planned: true },
  { key: "loc", name: "Amazon Location Service", job: "Finds the cars entering the warning zone", logo: "/aws/location.svg", planned: true },
  { key: "pol", name: "Amazon Polly", job: "Speaks the alert in Hindi or English", logo: "/aws/polly.svg" },
];

export default function AwsStack() {
  const root = useRef<HTMLElement>(null);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    // the bend that joins Lambda to DynamoDB is as tall as the gap between the two rows
    const measure = () => {
      const a = el.querySelector<HTMLElement>(".aw-n3");
      const b = el.querySelector<HTMLElement>(".aw-n4");
      if (a && b) el.style.setProperty("--elbow-h", `${b.offsetTop - a.offsetTop}px`);
      const top = el.querySelector<HTMLElement>(".aw-n0");
      const low = el.querySelector<HTMLElement>(".aw-n7");
      if (top && low) el.style.setProperty("--loop-h", `${low.offsetTop - top.offsetTop}px`);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      el.classList.add("in");
      return () => ro.disconnect();
    }
    el.classList.add("js");
    const io = new IntersectionObserver(
      ([e]) => {
        el.classList.toggle("live", e.isIntersecting);
        if (e.isIntersecting) el.classList.add("in");
      },
      { threshold: 0.2 }
    );
    io.observe(el);
    return () => { io.disconnect(); ro.disconnect(); };
  }, []);

  return (
    <section ref={root} className="aw" aria-labelledby="aw-title">
      <div className="aw-head">
        <h2 id="aw-title" className="aw-title">Built on AWS.</h2>
        <div className="aw-side">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="aw-logo" src="/aws/aws-logo.svg" alt="AWS" />
          <p className="aw-lede">
          Lambda, DynamoDB and Polly run today. The services marked planned complete the pipeline: readings flow left to right across the top, then the warning flows back along the bottom.
          </p>
        </div>
      </div>

      <ol className="aw-map">
        {NODES.map((n, i) => (
          <li key={n.key} className={`aw-node aw-n${i}`} style={{ ["--i" as string]: i }}>
            {i > 0 && <span className="aw-link" aria-hidden><i /></span>}
            {i === 0 && <span className="aw-loop" aria-hidden><i /></span>}
            <span className="aw-icon">
              {n.logo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={n.logo} alt="" width={96} height={96} />
              ) : (
                <svg viewBox="0 0 80 80" width="96" height="96" aria-hidden>
                  <rect x="24" y="8" width="32" height="64" rx="7" fill="#15120f" />
                  <rect x="29" y="16" width="22" height="40" rx="3" fill="#f7f5f1" />
                  <circle cx="40" cy="64" r="2.5" fill="#f7f5f1" />
                  <path className="aw-sig" d="M62 26 q8 14 0 28 M68 20 q12 20 0 40" fill="none" stroke="#e10600" strokeWidth="3.5" strokeLinecap="round" />
                  <path className="aw-sig aw-sig2" d="M18 26 q-8 14 0 28 M12 20 q-12 20 0 40" fill="none" stroke="#e10600" strokeWidth="3.5" strokeLinecap="round" />
                </svg>
              )}
            </span>
            <span className="aw-name">{n.name}</span>
            {"planned" in n && <span className="aw-planned">Planned</span>}
            <span className="aw-job">{n.job}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
