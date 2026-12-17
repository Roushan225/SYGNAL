"use client";

import { navigateTo } from "@/lib/progress";
import { PROJECT_LINKS } from "@/data/team";
import "./finale.css";

const ASSET_CREDITS = [
  {
    name: "Ferrari 458 Italia",
    creator: "vicent091036 (via Three.js examples)",
    licence: "Unconfirmed — verify on Sketchfab",
    href: "https://sketchfab.com/3d-models/ferrari-458-italia-57bf6cc56931426e87494f554df1dab6",
  },
  {
    name: "Rolls Royce",
    creator: "David Sirera",
    licence: "CC-BY 3.0",
    href: "https://poly.pizza/m/3DtJTlxgO_U",
  },
  {
    name: "CAR Model",
    creator: "Ignition Labs",
    licence: "CC-BY 3.0",
    href: "https://poly.pizza/m/5zUWP5UsLg-",
  },
  {
    name: "Tree Collection (Birch, Pine, Simple, Stylized)",
    creator: "NicolasBrueckner",
    licence: "CC-BY 3.0",
    href: "https://poly.pizza/u/NicolasBrueckner",
  },
  {
    name: "Radio Tower",
    creator: "Poly by Google",
    licence: "CC-BY 3.0",
    href: "https://poly.pizza/m/5c41ysnNFio",
  },
  {
    name: "City Kit Buildings",
    creator: "Kenney",
    licence: "CC0 1.0",
    href: "https://poly.pizza/bundle/City-Kit-0CkvGrBJ0u",
  },
  {
    name: "Police Car (unused)",
    creator: "Quaternius",
    licence: "CC0 1.0",
    href: "https://poly.pizza/m/BwwnUrWGmV",
  },
];

export default function Footer() {
  return (
    <footer className="fx-foot">
      <div className="fx-foot-in">
        <nav className="fx-foot-nav" aria-label="Footer">
          <a href="#built" onClick={(e) => { e.preventDefault(); navigateTo("#built"); }}>System design</a>
          <a href="#story" onClick={(e) => { e.preventDefault(); navigateTo("#story"); }}>The demo</a>
          <a href="#team" onClick={(e) => { e.preventDefault(); navigateTo("#team"); }}>Team</a>
          <a href="#contact" onClick={(e) => { e.preventDefault(); navigateTo("#contact"); }}>Contact</a>
          <a href={PROJECT_LINKS.githubRepo} target="_blank" rel="noopener noreferrer">GitHub ↗</a>
        </nav>
        <p className="fx-foot-note">A fog-crash early warning for highways. Built for WeMakeDevs × AWS Winter Hacks by Dev Chalana, Raunak Srivastava, Saima Akhtar and Roushan Kumar.</p>
        <details className="fx-credits">
          <summary>3D asset credits</summary>
          <ul>
            {ASSET_CREDITS.map((c) => (
              <li key={c.name}>
                <a href={c.href} target="_blank" rel="noopener noreferrer">{c.name}</a> by {c.creator} · {c.licence}
              </li>
            ))}
          </ul>
        </details>
      </div>
      <div className="fx-mark" aria-hidden>
        <svg width="0" height="0" style={{ position: "absolute" }}>
          <filter id="fx-paint" x="-5%" y="-10%" width="110%" height="120%">
            <feTurbulence type="fractalNoise" baseFrequency="0.028" numOctaves="3" seed="7" result="warp" />
            <feDisplacementMap in="SourceGraphic" in2="warp" scale="16" xChannelSelector="R" yChannelSelector="G" result="rough" />
            <feTurbulence type="fractalNoise" baseFrequency="0.7 0.05" numOctaves="2" seed="3" result="dry" />
            <feColorMatrix in="dry" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  9 0 0 0 -2.9" result="mask" />
            <feComposite in="rough" in2="mask" operator="in" />
          </filter>
        </svg>
        <span className="fx-word">SYGNAL</span>
      </div>
    </footer>
  );
}
