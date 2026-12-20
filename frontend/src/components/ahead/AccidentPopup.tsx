"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { nearestPolice, placeOnDemoRoad, safeStopBefore } from "@/lib/ahead/demo-road";
import type { LoggedStep, ResponseStep } from "@/lib/ahead/response-log";
import type { OperationalAlert } from "@/lib/ahead/types";
import "./accident-popup.css";

interface Latest {
  incident: OperationalAlert | null;
  steps: LoggedStep[];
  now: number;
}

const SEEN = "ahead-accidents-seen";
const seen = () => (sessionStorage.getItem(SEEN) ?? "").split(",");
/** the control room's button sends this to bring the accident back */
export const OPEN_ACCIDENT = "sygnal:open-accident";
/** kilometres shown either side of the accident */
const REACH = 6;

/** Takes over any control room page when the detector files a new accident, and reloads that page's data. `delay` (ms) lets the road be seen stopping first. */
export default function AccidentPopup({ delay = 0 }: { delay?: number }) {
  const router = useRouter();
  const [latest, setLatest] = useState<(Latest & { incident: OperationalAlert; ahead: number }) | null>(null);
  const [silent, setSilent] = useState(false);
  const shown = useRef("");
  const opensAt = useRef(0);

  const speak = useCallback((id: string) => {
    const audio = new Audio(`/api/ahead/accident/voice?incident=${encodeURIComponent(id)}`);
    // a browser may hold sound back until the page has been clicked once
    audio.play().then(() => setSilent(false), () => setSilent(true));
  }, []);

  const check = useCallback(async () => {
    const res = await fetch("/api/ahead/accident/latest").catch(() => null);
    if (!res?.ok) return;
    const found = (await res.json()) as Latest;
    const incident = found.incident;
    if (!incident || seen().includes(incident.id)) return;
    const fresh = incident.id !== shown.current;
    if (fresh && incident.status === "cleared") return;
    if (fresh) {
      shown.current = incident.id;
      opensAt.current = Date.now() + delay;
      speak(incident.id);
      router.refresh();
    }
    if (Date.now() >= opensAt.current) setLatest({ ...found, incident, ahead: found.now - Date.now() });
  }, [router, speak, delay]);

  useEffect(() => {
    const first = setTimeout(check, 0);
    const timer = setInterval(check, 1500);
    const reopen = () => {
      sessionStorage.setItem(SEEN, seen().filter((id) => id !== shown.current).join(","));
      opensAt.current = 0;
      // after a reload nothing has been shown yet, so every closed one counts
      if (!shown.current) sessionStorage.removeItem(SEEN);
      void check().then(check);
    };
    window.addEventListener(OPEN_ACCIDENT, reopen);
    return () => {
      window.removeEventListener(OPEN_ACCIDENT, reopen);
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [check]);

  const close = useCallback(() => {
    sessionStorage.setItem(SEEN, [...seen(), shown.current].join(","));
    setLatest(null);
  }, []);

  if (!latest) return null;
  return <Panel key={latest.incident.id} {...latest} silent={silent} speak={speak} check={check} close={close} />;
}

function Panel({ incident, steps, ahead, silent, speak, check, close }: Latest & { incident: OperationalAlert; ahead: number; silent: boolean; speak: (id: string) => void; check: () => Promise<void>; close: () => void }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [clock, setClock] = useState(0);
  const [arrived, setArrived] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const began = Date.parse(incident.reportedAt);
  const cleared = incident.status === "cleared";
  const patrolSent = incident.status === "patrol_sent" || cleared;

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
    // one frame later, so the cars are seen driving in
    const timer = setTimeout(() => setArrived(true), 400);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (cleared) {
      const timer = setTimeout(close, 4000);
      return () => clearTimeout(timer);
    }
    const tick = () => setClock(Math.max(0, Date.now() + ahead - began));
    const timer = setInterval(tick, 100);
    return () => clearInterval(timer);
  }, [ahead, began, cleared, close]);

  const move = async (status: "patrol_sent" | "cleared") => {
    setBusy(true);
    setProblem("");
    const res = await fetch("/api/ahead/accident/latest", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id: incident.id, status }),
    }).catch(() => null);
    await check();
    setBusy(false);
    if (!res?.ok) setProblem("That did not go through. Try again.");
    router.refresh();
  };

  const label = incident.title.replace("Sudden stop detected at ", "");
  const place = placeOnDemoRoad(label);
  const stop = place && safeStopBefore(place.km);
  const police = place && nearestPolice(place.km);
  const policeKm = police && Number(police.name.match(/KM (\d+)/)?.[1]);
  const at = (km: number) => (place ? 50 + ((km - place.km) / REACH) * 50 : 50);
  const done = (step: ResponseStep) => steps.find((s) => s.step === step);

  const lines: { step?: ResponseStep; text: string; waiting: string; failed: string }[] = [
    { text: done("lambda") ? "Accident detected by AWS Lambda" : "Accident detected", waiting: "", failed: "" },
    { step: "authority", text: "Highway authority told on Telegram", waiting: "Highway authority", failed: "The authority message was not sent" },
    { step: "driver", text: "Driver behind warned", waiting: "Driver behind", failed: "The driver message was not sent" },
    ...(stop ? [{ step: "safeStop" as const, text: `Drivers further back sent to ${stop.name}`, waiting: "Drivers further back", failed: "The safe stop message was not sent" }] : []),
    { step: "patrol", text: police ? `Patrol called from ${police.name.split(" & ")[0]}, ${police.km} km away` : "Patrol called", waiting: "Patrol", failed: "The patrol message was not sent" },
  ];

  const seconds = Math.floor(clock / 1000);
  return (
    <dialog ref={dialog} role="alertdialog" aria-labelledby="ac-title" className={`ac${cleared ? " ac-over" : ""}`} onCancel={(e) => { e.preventDefault(); close(); }}>
      <div className="ac-top">
        <div>
          <p className="ac-state"><i aria-hidden="true" />{cleared ? "Road clear" : patrolSent ? "Patrol on the way" : "Accident detected"}</p>
          <h2 id="ac-title">{label}</h2>
          <p className="ac-sum">{cleared ? "Drivers have been told on the driver map." : incident.summary}</p>
        </div>
        <p className="ac-clock"><b>{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}</b>since it was detected</p>
      </div>

      {place && (
        <div className="ac-road" aria-hidden="true">
          <div className="ac-tar" />
          <div className="ac-fog" />
          {[-4, -2, 0, 2, 4].map((d) => <span key={d} className="ac-km" style={{ left: `${at(place.km + d)}%` }}>km {Math.round((place.km + d) * 10) / 10}</span>)}
          {stop && <div className="ac-mark" style={{ left: `${at(stop.km)}%`, color: "var(--amber)" }}><b>Safe stop</b><span>{stop.name.replace(/^KM \d+ /, "").split(" & ")[0]}</span></div>}
          {policeKm ? <div className="ac-mark" style={{ left: `${at(policeKm)}%`, color: "var(--blue)" }}><b>Police post</b><span>{police!.km} km away</span></div> : null}
          {!cleared && (
            <>
              <div className="ac-mark" style={{ left: "50%", color: "var(--red)" }}><b>Accident</b></div>
              <div className="ac-pulse" style={{ left: "50%" }}><i /><i /><i /></div>
              {[0, 1, 2, 3].map((i) => <div key={i} className="ac-car ac-hit" style={{ left: `calc(50% - ${i * 30}px)`, opacity: 1 - i * 0.15 }} />)}
            </>
          )}
          {stop && <div className="ac-car ac-warned" style={{ left: cleared ? "120%" : arrived && done("driver") ? `${at(stop.km)}%` : "-4%" }} />}
          {policeKm ? <div className="ac-car ac-patrol" style={{ left: patrolSent ? "calc(50% + 46px)" : `${at(policeKm)}%`, animationPlayState: patrolSent ? "running" : "paused" }} /> : null}
        </div>
      )}

      <div className="ac-low">
        <ol className="ac-steps">
          {lines.map(({ step, text, waiting, failed }) => {
            const logged = step && done(step);
            const isDone = !step || Boolean(logged) || (step === "patrol" && patrolSent);
            const bad = logged && !logged.ok;
            return (
              <li key={text + isDone} className={isDone ? `ac-done${bad ? " ac-failed" : ""}` : ""}>
                <time>{!step ? "0 s" : logged ? `+${Math.max(0, (logged.at - began) / 1000).toFixed(1)} s` : ""}</time>
                <span>{bad ? failed : isDone ? text : waiting}</span>
              </li>
            );
          })}
        </ol>
        <div className="ac-do">
          {problem && <p role="alert" className="ac-note" style={{ color: "var(--amber)" }}>{problem}</p>}
          {!cleared && (
            <button type="button" autoFocus disabled={busy} className={`ac-main${patrolSent ? " ac-clear" : ""}`} onClick={() => void move(patrolSent ? "cleared" : "patrol_sent")}>
              {busy ? "Sending" : patrolSent ? "Road cleared" : "Send patrol"}
            </button>
          )}
          {silent && <button type="button" onClick={() => speak(incident.id)}>Play voice</button>}
          <Link href={`/dashboard/incidents#${incident.id}`} onClick={close}>Open in Incidents</Link>
          {!cleared && <button type="button" onClick={close}>Close</button>}
          {incident.isSimulated && <p className="ac-note">Simulated vehicles and police post</p>}
        </div>
      </div>
    </dialog>
  );
}
