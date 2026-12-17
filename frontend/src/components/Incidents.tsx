"use client";

import { useEffect, useRef } from "react";
import gsap from "gsap";
import { navigateTo } from "@/lib/progress";
import SystemDesign from "./SystemDesign";
import AwsStack from "./AwsStack";
import "./incidents.css";

const YEARS = [
  { y: "2019", v: 33602 },
  { y: "2020", v: 26541 },
  { y: "2021", v: 28934 },
  { y: "2022", v: 34262 },
];
const MAX = 34262;

const INCIDENTS = [
  {
    n: 13,
    unit: "people killed",
    where: "Yamuna Expressway, Mathura, India",
    when: "16 December 2025, about 4:30 am",
    what: "Seven or more buses and three smaller vehicles collided in **dense fog**, and several **caught fire**. First reports said **4 dead and 25 injured**; later reports said **13 dead and 35 injured**.",
    photo: "/incidents/photo-4.png",
    alt: "A damaged white SUV with its door open beside a truck on a foggy Indian highway.",
    credit: "",
    pos: "50% 62%",
    seeLabel: "How the count grew",
    see: "4 dead at first, then 13",
    links: [
      { t: "ThePrint", h: "https://theprint.in/india/mathura-4-killed-25-injured-in-yamuna-expressway-pile-up-buses-catch-fire/2806565" },
      { t: "Deccan Chronicle", h: "https://www.deccanchronicle.com/nation/several-buses-catch-fire-on-delhi-agra-expressway-casualties-feared-1924178" },
    ],
  },
  {
    n: 17,
    unit: "vehicles",
    where: "Highway 99, Fresno, California",
    when: "11 January 2026, morning",
    what: "A pile-up in **extremely dense fog** killed a **61-year-old man**. Others, including children, were hurt.",
    photo: "/incidents/photo-2.png",
    alt: "A wrecked pickup crushed between two large trailers on a foggy highway.",
    credit: "",
    pos: "50% 55%",
    seeLabel: "What drivers could see",
    see: "10 to 15 feet",
    links: [{ t: "ABC7 Los Angeles", h: "https://abc7.com/post/man-killed-massive-17-vehicle-pileup-crash-highway-99-fresno-california-amid-dense-fog/18391505/" }],
  },
  {
    n: 86,
    unit: "vehicles",
    where: "Trakia motorway near Yambol, Bulgaria",
    when: "10 November 2026, just after 7 am",
    what: "Two pile-ups, one in each direction. **At least 11 people were killed** and about 50 taken to hospital. Counts differed between reports.",
    photo: "/incidents/photo-1.png",
    alt: "A fire engine and wrecked trucks in thick fog on a motorway.",
    credit: "Photo: Hindustan Times",
    tint: 0.72,
    filter: "grayscale(1) contrast(1.45) brightness(0.8)",
    side: true,
    pos: "50% 62%",
    seeLabel: "What drivers could see",
    see: "About 10 m, down from 70 to 80 m",
    links: [{ t: "HNGN", h: "https://www.hngn.com/articles/273764/20261110/fog-triggers-86-vehicle-pile-ups-bulgarian-motorway-killing-least-11.htm" }],
  },
];

// **text** in a report is shown as a red-on-white highlight
const hl = (t: string) =>
  t.split("**").map((part, i) => (i % 2 ? <mark className="i-hot" key={i}>{part}</mark> : part));

const fmt = (n: number) => Math.round(n).toLocaleString("en-US");

gsap.config({ nullTargetWarn: false });

export default function Incidents({ part = "strip" }: { part?: "strip" | "reveal" | "build" | "stats" }) {
  const root = useRef<HTMLElement>(null);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const mm = gsap.matchMedia();

    mm.add("(prefers-reduced-motion: no-preference)", () => {
      const ctx = gsap.context(() => {
        const q = (sel: string) => gsap.utils.toArray<HTMLElement>(sel, el);
        const seen = new WeakSet<Element>();

        // hold everything in its "before" pose until it comes into view
        gsap.set(".i-word > span", { yPercent: 115 });
        gsap.set([".i-close h3", ".i-lede", ".i-cap", ".i-fact > span", ".i-where", ".i-when", ".i-see", ".i-close p", ".i-close .i-btn"], { opacity: 0, y: 24 });
        gsap.set(".i-bar-fill", { scaleY: 0 });
        gsap.set(".i-panel", { clipPath: "inset(100% 0% 0% 0%)" });
        gsap.set(".i-bar b, .i-bar span", { opacity: 0 });
        q(".i-count").forEach((c) => (c.textContent = "0"));

        // the name section: three lines from the three photographs meet at a red lamp, then the name appears
        const nameEl = el.querySelector<HTMLElement>(".i-name");
        const linkPaths = q(".i-link-path") as unknown as SVGPathElement[];
        const lens = linkPaths.map((pth) => pth.getTotalLength());
        linkPaths.forEach((pth, i) => gsap.set(pth, { strokeDasharray: lens[i], strokeDashoffset: lens[i] }));
        gsap.set(".i-name-letter > span", { yPercent: 118 });
        gsap.set(".i-name-lamp", { scale: 0 });
        gsap.set(".i-name-sub, .i-how", { opacity: 0, y: 24 });
        gsap.set(".i-signal", { opacity: 0 });
        let nameTweens: gsap.core.Tween[] = [];
        const playName = () => {
          if (!nameEl) return;
          const box = nameEl.querySelector<HTMLElement>(".i-name-lines")!;
          const tl = gsap.timeline();
          tl.to(linkPaths, { strokeDashoffset: 0, duration: 1.7, ease: "power2.inOut", stagger: 0.18 }, 0)
            .to(".i-name-lamp", { scale: 1, duration: 1, ease: "back.out(1.7)" }, 1.5)
            .to(".i-name-letter > span", { yPercent: 0, duration: 1.3, ease: "expo.out", stagger: 0.08 }, 1.7)
            .to(".i-name-sub, .i-how", { opacity: 1, y: 0, duration: 1, ease: "expo.out", stagger: 0.12 }, 2.5)
            .add(() => {
              // after it connects: small signals keep travelling from each photograph down to the lamp
              const sigs = q(".i-signal");
              linkPaths.forEach((pth, i) => {
                const o = { p: 0 };
                nameTweens.push(
                  gsap.to(o, {
                    p: 1, duration: 2.6, ease: "power1.inOut", repeat: -1, repeatDelay: 1.2, delay: i * 0.7,
                    onUpdate: () => {
                      const pt = pth.getPointAtLength(o.p * lens[i]);
                      const sx = box.clientWidth / 1440;
                      const sy = box.clientHeight / 360;
                      gsap.set(sigs[i], { x: pt.x * sx, y: pt.y * sy, opacity: o.p > 0.02 && o.p < 0.98 ? 1 : 0 });
                    },
                  }),
                );
              });
            }, 3);
          gsap.to(".i-name-lamp b", { scale: 2.6, opacity: 0, duration: 3.2, ease: "power1.out", repeat: -1, stagger: 1.6, delay: 2.6 });
          gsap.to(".i-how svg", { y: 6, duration: 0.9, ease: "sine.inOut", repeat: -1, yoyo: true, delay: 3 });
          gsap.to(".i-name-lamp em", { scale: 1.12, duration: 2.2, ease: "sine.inOut", yoyo: true, repeat: -1, delay: 2.6 });
        };

        const reveal = (target: Element) => {
          if (seen.has(target)) return;
          seen.add(target);
          const t = target as HTMLElement;
          if (t.classList.contains("i-name")) { playName(); return; }
          const tl = gsap.timeline({ defaults: { ease: "expo.out" } });
          const words = t.querySelectorAll(".i-word > span");
          if (words.length) tl.to(words, { yPercent: 0, duration: 1.2, stagger: 0.09 }, 0);
          const fades = t.querySelectorAll(".i-close h3, .i-lede, .i-cap, .i-fact > span, .i-where, .i-when, .i-see, .i-close p, .i-close .i-btn");
          if (fades.length) tl.to(fades, { opacity: 1, y: 0, duration: 1, stagger: 0.09 }, 0.25);
          const panels = t.querySelectorAll(".i-panel");
          if (panels.length) tl.to(panels, { clipPath: "inset(0% 0% 0% 0%)", duration: 1.3, ease: "expo.inOut", stagger: 0.15 }, 0);
          const counts = t.querySelectorAll<HTMLElement>(".i-count");
          counts.forEach((c) => {
            const end = Number(c.dataset.to);
            const o = { v: 0 };
            tl.to(o, { v: end, duration: 2.2, ease: "power3.out", onUpdate: () => (c.textContent = fmt(o.v)) }, 0.1);
          });
          const fills = t.querySelectorAll(".i-bar-fill");
          if (fills.length) {
            tl.to(fills, { scaleY: 1, duration: 1.4, stagger: 0.12 }, 0.2);
            tl.to(t.querySelectorAll(".i-bar b, .i-bar span"), { opacity: 1, duration: 0.8, stagger: 0.06 }, 0.6);
          }
        };

        const io = new IntersectionObserver(
          (entries) => entries.forEach((e) => e.isIntersecting && reveal(e.target)),
          { threshold: 0.25 },
        );
        q(".i-strip, .i-name, .i-a, .i-close").forEach((s) => io.observe(s));

        // the photographs drift slowly, so the page is never still
        gsap.to(".i-photo", { scale: 1.05, duration: 16, ease: "sine.inOut", yoyo: true, repeat: -1, stagger: 2 });

        // idle: the red lamps breathe, as on the first screen
        gsap.to(".i-lamp", { scale: 1.35, opacity: 0.45, duration: 1.3, ease: "sine.inOut", yoyo: true, repeat: -1, stagger: 0.4 });
        // the lamp behind the number breathes, with rings leaving it and fog crossing it, as on the first screen
        gsap.from(".i-a-disc-wrap", { scale: 0.6, opacity: 0, duration: 1.8, ease: "expo.out", transformOrigin: "70% 30%" });
        gsap.to(".i-a-disc", { scale: 1.035, duration: 2.4, ease: "sine.inOut", yoyo: true, repeat: -1 });
        gsap.fromTo(".i-a-ring", { scale: 1, opacity: 0.22 }, { scale: 1.3, opacity: 0, duration: 4.8, ease: "power1.out", repeat: -1, stagger: 2.4 });
        gsap.to(".i-a-fog.f1", { xPercent: 30, duration: 19, ease: "sine.inOut", yoyo: true, repeat: -1 });
        gsap.to(".i-a-fog.f2", { xPercent: -26, duration: 25, ease: "sine.inOut", yoyo: true, repeat: -1 });

        // the last bar keeps a slow pulse: this is the year to look at
        gsap.to(".i-bar.last .i-bar-fill", { opacity: 0.78, duration: 1.6, ease: "sine.inOut", yoyo: true, repeat: -1 });

        return () => { io.disconnect(); nameTweens.forEach((t) => t.kill()); };
      }, el);
      return () => ctx.revert();
    });

    return () => mm.revert();
  }, [part]);

  return (
    <section
      ref={root}
      id={part === "strip" ? "problem" : undefined}
      className="i-sec"
      aria-labelledby={part === "stats" ? "problem-title" : undefined}
      aria-label={part === "strip" ? "Recent fog pile-ups" : part === "reveal" ? "Why SYGNAL exists" : undefined}
    >
      {part === "strip" && (<>
      <div className="i-strip">
        {INCIDENTS.map((x) => (
          <article className="i-panel" key={x.where} tabIndex={0}>
            <img className="i-photo" src={x.photo} alt={x.alt} style={{ objectPosition: x.pos, ...("filter" in x ? { filter: x.filter } : {}) }} />
            <div className="i-tint" aria-hidden style={"tint" in x ? { opacity: x.tint } : undefined} />
            <div className="i-scrim" aria-hidden />
            {x.credit && <span className="i-credit">{x.credit}</span>}
            <div className="i-panel-body">
              <div className="i-num">
                <span className="i-count" data-to={x.n}>{x.n}</span>
                <small>{x.unit}</small>
              </div>
              <h4 className="i-where">{x.where}</h4>
              <p className="i-when">{x.when}</p>
              <p className="i-see">
                <span className="i-lamp" aria-hidden />
                <span>{x.seeLabel}:</span> <mark className="i-hot strong">{x.see}</mark>
              </p>
              <p className="i-what">{hl(x.what)}</p>
              <p className="i-src">
                Reported by{" "}
                {x.links.map((l, i) => (
                  <span key={l.h}>
                    {i > 0 && ", "}
                    <a href={l.h} target="_blank" rel="noopener noreferrer">{l.t}</a>
                  </span>
                ))}
              </p>
            </div>
          </article>
        ))}
      </div>

      <p className="i-note">
        Figures are as stated in the linked reports. Early casualty counts often change, so the numbers above may differ from official final tolls.
      </p>
      </>)}
      {part === "reveal" && (<>
      <div className="i-close">
        <h3>Nobody is warning the cars behind.</h3>
        <div>
          <p>
            In December 2024 the government said the weather department had no plans for an advanced fog-warning system on roads.
          </p>
          <p className="i-close-last">So we built one.</p>
        </div>
      </div>
      <div className="i-name" aria-label="SYGNAL">
        <div className="i-name-lines" aria-hidden>
          <svg viewBox="0 0 1440 360" preserveAspectRatio="none">
            <path className="i-link-path" d="M240 0 C240 190 720 150 720 360" />
            <path className="i-link-path" d="M720 0 L720 360" />
            <path className="i-link-path" d="M1200 0 C1200 190 720 150 720 360" />
          </svg>
          <i className="i-signal" />
          <i className="i-signal" />
          <i className="i-signal" />
          <span className="i-name-lamp"><b /><b /><em /></span>
        </div>
        <p className="i-name-word" aria-hidden>
          {["S", "Y", "G", "N", "A", "L"].map((l, i) => (
            <span className="i-name-letter" key={i}><span>{l}</span></span>
          ))}
        </p>
        <h2 className="i-sr">SYGNAL</h2>
        <p className="i-name-sub">
          The early warning that reaches the cars behind, before the fog hides the stop.
        </p>
        <button type="button" className="i-how" onClick={() => navigateTo("#story")}>
          How it works
          <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden>
            <path d="M10 3v13M4.5 10.5 10 16l5.5-5.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </div>

      <div className="i-bridge" aria-hidden />
      </>)}
      {part === "build" && (<>
      <div className="i-bridge-out" aria-hidden />
      <SystemDesign />
      <AwsStack />
      </>)}
      {part === "stats" && (<>
      <div className="i-a">
        <div className="i-a-stage" aria-hidden>
          <div className="i-a-disc-wrap">
            <div className="i-a-ring" />
            <div className="i-a-ring" />
            <div className="i-a-disc" />
            <div className="i-a-fogs">
              <div className="i-a-fog f1" />
              <div className="i-a-fog f2" />
            </div>
          </div>
        </div>

        <div className="i-a-top">
          <h2 id="problem-title" className="i-title" aria-label="Fog hides the stop.">
            {["Fog", "hides", "the", "stop."].map((w) => (
              <span className="i-word" key={w} aria-hidden>
                <span>{w}</span>
              </span>
            ))}
          </h2>
          <p className="i-lede">
            {hl("Traffic stops inside the fog. The drivers behind do not see it until they are already on top of it. In India alone the official count of **foggy-weather road accidents was 34,262** in 2022.")}
          </p>
        </div>

        <div className="i-bigwrap">
          <span className="i-big">
            <span className="i-count" data-to="34262">34,262</span>
          </span>
          <p className="i-cap">
            road accidents in foggy or misty weather in India in 2022. Ministry of Road Transport and Highways figures, as given by the Press Information Bureau (<a href="https://pib.gov.in/PressReleasePage.aspx?PRID=2083424" target="_blank" rel="noopener noreferrer">PIB, December 2024</a>).
          </p>
        </div>

        <div className="i-facts">
          <div className="i-fact">
            <b><span className="i-count" data-to="94">94</span></b>
            <span>foggy-weather accidents every day, on average (34,262 divided by 365)</span>
          </div>
          <div className="i-fact">
            <b><span className="i-count" data-to="7">7</span><i>in 100</i></b>
            <span>of all 4,61,312 road accidents that year happened in fog or mist</span>
          </div>
          <div className="i-bars" role="img" aria-label="Foggy-weather road accidents in India: 33,602 in 2019, 26,541 in 2020, 28,934 in 2021, 34,262 in 2022.">
            {YEARS.map((d, i) => (
              <div className={`i-bar${i === YEARS.length - 1 ? " last" : ""}`} key={d.y}>
                <b>{d.v.toLocaleString("en-US")}</b>
                <div className="i-bar-fill" style={{ height: `${(d.v / MAX) * 100}%` }} />
                <span>{d.y}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      </>)}
    </section>
  );
}
