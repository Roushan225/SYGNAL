"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { OPEN_ACCIDENT } from "@/components/ahead/AccidentPopup";
import RoadWall from "@/components/ahead/RoadWall";
import { placeOnDemoRoad } from "@/lib/ahead/demo-road";
import type { OperationalAlert } from "@/lib/ahead/types";

export interface WeatherNow {
  temperatureC: number | null;
  visibilityMeters: number | null;
  description: string | null;
}

const STATUS: Record<string, [string, string]> = { patrol_sent: ["Patrol sent", "cr-sent"], cleared: ["Cleared", "cr-done"] };
const placeOf = (alert: OperationalAlert) => alert.title.replace("Sudden stop detected at ", "");
const ist = (iso: string | number, options: Intl.DateTimeFormatOptions) => new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", ...options });

/** One wall: what is happening on the road, and the one thing to do about it. */
export default function ControlRoom({ recent, weather, highway }: { recent: OperationalAlert[]; weather: WeatherNow | null; highway: string }) {
  const [live, setLive] = useState<OperationalAlert | null>(null);
  const [clock, setClock] = useState("");

  useEffect(() => {
    const look = async () => {
      const res = await fetch("/api/ahead/accident/latest").catch(() => null);
      if (!res?.ok) return;
      const { incident } = (await res.json()) as { incident: OperationalAlert | null };
      setLive((now) => (now?.id === incident?.id && now?.status === incident?.status ? now : incident));
    };
    const tick = () => setClock(ist(Date.now(), { hour: "numeric", minute: "2-digit" }));
    const first = setTimeout(() => {
      void look();
      tick();
    }, 0);
    const a = setInterval(look, 1500);
    const b = setInterval(tick, 5000);
    return () => {
      clearTimeout(first);
      clearInterval(a);
      clearInterval(b);
    };
  }, []);

  const open = live && live.status !== "cleared" ? live : null;
  const place = open && placeOnDemoRoad(placeOf(open));
  const patrol = open?.status === "patrol_sent";
  // the list comes from the server; the live one may be a step ahead of it
  const list = recent.map((alert) => (alert.id === live?.id ? live : alert));

  return (
    <main className={`cr-wall${open ? " cr-alarm" : ""}`}>
      <RoadWall state={place ? { km: place.km, patrol } : null} />
      <div className="cr-top">
        <div role="status">
          <h1 key={open ? open.id + open.status : "clear"}>{open ? (patrol ? "Patrol on the way" : "Traffic has stopped") : live ? "Road clear" : "Traffic is moving"}</h1>
          <p className="cr-sub">{open ? `${placeOf(open)}. ${open.summary}` : `Watching ${highway}, km 10 to 46. SYGNAL raises the alarm by itself.`}</p>
        </div>
        <div className="cr-now">
          <b>{clock || " "}</b>
          {weather && (
            <p>
              {weather.temperatureC !== null && `${Math.round(weather.temperatureC)}°C`}
              {weather.description && `, ${weather.description.toLowerCase()}`}
              {weather.visibilityMeters !== null && <><br />Visibility {weather.visibilityMeters >= 1000 ? `${Math.round(weather.visibilityMeters / 1000)} km` : `${weather.visibilityMeters} m`}</>}
            </p>
          )}
        </div>
      </div>

      <div className="cr-low">
        <section className="cr-last" aria-label="Latest accidents">
          <h2>Latest accidents</h2>
          <ul>
            {list.length === 0 && <li className="cr-sub">None recorded.</li>}
            {list.map((alert) => {
              const [text, look] = STATUS[alert.status] ?? ["Needs action", "cr-open"];
              return (
                <li key={alert.id}>
                  <Link href={`/dashboard/incidents#${alert.id}`}>
                    <span>{placeOf(alert)}</span>
                    <time dateTime={alert.reportedAt}>{ist(alert.reportedAt, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</time>
                    <span className={`cr-st ${look}`}>{text}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
        <div className="cr-act">
          {open ? (
            <button type="button" className="cr-big" onClick={() => window.dispatchEvent(new Event(OPEN_ACCIDENT))}>{patrol ? "Open accident" : "Respond"}</button>
          ) : (
            <Link href="/fog-test/setup" className="cr-big">Run the demo</Link>
          )}
          <p>Simulated traffic</p>
        </div>
      </div>
    </main>
  );
}
