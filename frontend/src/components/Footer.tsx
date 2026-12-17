"use client";

import { navigateTo } from "@/lib/progress";
import { PROJECT_LINKS } from "@/data/team";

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
    <footer className="site-footer">
      <div className="ed-wrap">
        <div className="footer-top">
          <div className="footer-brand-col">
            <a
              href="#"
              className="footer-brand"
              onClick={(e) => {
                e.preventDefault();
                navigateTo(0);
              }}
            >
              SYGNAL
            </a>
            <p className="footer-note">
              Fog-crash early-warning concept for highway corridors. Built for WeMakeDevs × AWS Winter Hacks. All on-page telemetry, radar/tower signals, and driver alerts are simulated.
            </p>
          </div>

          <nav className="footer-nav" aria-label="Footer">
            <div>
              <h3>Explore</h3>
              <ul>
                <li><a href="#story" onClick={(e) => { e.preventDefault(); navigateTo("#story"); }}>3D Simulation</a></li>
                <li><a href="#problem" onClick={(e) => { e.preventDefault(); navigateTo("#problem"); }}>The Problem</a></li>
                <li><a href="#how" onClick={(e) => { e.preventDefault(); navigateTo("#how"); }}>How It Works</a></li>
              </ul>
            </div>
            <div>
              <h3>Project</h3>
              <ul>
                <li><a href="#team" onClick={(e) => { e.preventDefault(); navigateTo("#team"); }}>Team</a></li>
                <li><a href="#contact" onClick={(e) => { e.preventDefault(); navigateTo("#contact"); }}>Contact</a></li>
                <li><a href="#status" onClick={(e) => { e.preventDefault(); navigateTo("#status"); }}>Implementation Status</a></li>
                <li><a href={PROJECT_LINKS.githubRepo} target="_blank" rel="noopener noreferrer">GitHub ↗</a></li>
              </ul>
            </div>
          </nav>
        </div>

        <div className="footer-credits" aria-labelledby="credits-heading">
          <h3 id="credits-heading">3D Asset Credits &amp; Licences</h3>
          <ul className="credits-list">
            {ASSET_CREDITS.map((c) => (
              <li key={c.name}>
                <a href={c.href} target="_blank" rel="noopener noreferrer">
                  {c.name}
                </a>{" "}
                by {c.creator} · <span>{c.licence}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="footer-bottom">
          <p>SYGNAL · Technical Lead: Dev Chalana · Team: Raunak Srivastava, Saima Akhtar, Roushan Kumar</p>
          <p>Simulated demonstration · No live AWS backend active</p>
        </div>
      </div>
    </footer>
  );
}
