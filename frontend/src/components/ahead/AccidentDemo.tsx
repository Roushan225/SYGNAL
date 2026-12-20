"use client";

import { useEffect, useRef, useState } from "react";
import type { AccidentAlert, Delivery } from "@/lib/ahead/accident";

const START_KM = 13.6;
const END_KM = 15.0;

interface Car {
  id: string;
  km: number;
  speed: number;
}

// c1 to c3 crash; f1 to f3 are the cars behind them
const startCars = (): Car[] =>
  [
    ["c1", 14.56],
    ["c2", 14.48],
    ["c3", 14.4],
    ["f1", 13.9],
    ["f2", 13.76],
    ["f3", 13.62],
  ].map(([id, km]) => ({ id: id as string, km: km as number, speed: 100 }));

function step(cars: Car[], crashTick: number | null, alert: AccidentAlert | null): Car[] {
  return cars.map((car, i) => {
    let speed = car.speed;
    if (crashTick !== null && car.id.startsWith("c")) {
      const t = crashTick - i; // they stop one after another
      speed = t <= 0 ? 100 : t === 1 ? 30 : 0;
    } else if (crashTick !== null && alert && car.km >= alert.warnFromKm - 0.45) {
      const gap = alert.queueTailKm - car.km - 0.03;
      speed = gap <= 0.01 ? 0 : Math.max(15, Math.min(car.speed, Math.round(gap * 220)));
    }
    let km = car.km + speed / 3600;
    if (crashTick === null && km > END_KM) km -= END_KM - START_KM;
    return { id: car.id, km, speed };
  });
}

// one player, so Reset can silence it
let player: HTMLAudioElement | null = null;
let voiceRun = 0;

function stopVoice() {
  voiceRun += 1;
  player?.pause();
  window.speechSynthesis?.cancel();
}

/** Amazon Polly first; the browser's own voice if Polly cannot be reached. */
async function speak(alert: AccidentAlert) {
  stopVoice();
  const run = voiceRun;
  for (const [lang, text, locale] of [
    ["en", alert.messageEn, "en-IN"],
    ["hi", alert.messageHi, "hi-IN"],
  ]) {
    if (run !== voiceRun) return;
    try {
      player = new Audio(`/api/ahead/accident/voice?lang=${lang}`);
      await new Promise<void>((resolve, reject) => {
        player!.onended = () => resolve();
        player!.onpause = () => resolve();
        player!.onerror = () => reject(new Error("no audio"));
        player!.play().catch(reject);
      });
    } catch {
      if (run !== voiceRun || !("speechSynthesis" in window)) return;
      const u = new SpeechSynthesisUtterance(text);
      u.lang = locale;
      window.speechSynthesis.speak(u);
    }
  }
}

const badge: Record<Delivery["status"], string> = {
  sent: "bg-emerald-100 text-emerald-800",
  failed: "bg-red-100 text-red-800",
  not_configured: "bg-amber-100 text-amber-800",
};

export default function AccidentDemo() {
  const [cars, setCars] = useState<Car[]>(startCars);
  const [alert, setAlert] = useState<AccidentAlert | null>(null);
  const [crashing, setCrashing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sim = useRef({ cars: startCars(), crashTick: null as number | null, alert: null as AccidentAlert | null, run: 0 });

  useEffect(() => {
    // load the voice early so the first alert plays without a wait
    for (const lang of ["en", "hi"]) fetch(`/api/ahead/accident/voice?lang=${lang}`).catch(() => {});
    // clear anything left from an earlier visit
    fetch("/api/ahead/accident", { method: "DELETE" }).catch(() => {});
    const timer = setInterval(async () => {
      const s = sim.current;
      const run = s.run;
      s.cars = step(s.cars, s.crashTick, s.alert);
      if (s.crashTick !== null) s.crashTick += 1;
      setCars(s.cars);
      try {
        const res = await fetch("/api/ahead/accident", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            readings: s.cars.map((c) => ({
              vehicleId: `${run}-${c.id}`,
              km: c.km,
              speedKmh: c.speed,
              observedAt: Date.now(),
            })),
          }),
        });
        if (!res.ok) throw new Error(`Server answered ${res.status}`);
        const { alert: next } = (await res.json()) as { alert: AccidentAlert | null };
        if (run !== s.run) return; // reset while the request was in flight
        setError(null);
        if (next && !s.alert) void speak(next);
        s.alert = next;
        setAlert(next);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Request failed");
      }
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  async function reset() {
    const s = sim.current;
    s.run += 1;
    s.crashTick = null;
    s.alert = null;
    s.cars = startCars();
    setCars(s.cars);
    setAlert(null);
    setCrashing(false);
    stopVoice();
    await fetch("/api/ahead/accident", { method: "DELETE" }).catch(() => {});
  }

  async function crash() {
    await reset();
    sim.current.crashTick = 0;
    setCrashing(true);
  }

  const x = (km: number) => `${Math.min(100, Math.max(0, ((km - START_KM) / (END_KM - START_KM)) * 100))}%`;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={crash} className="rounded-full bg-[#e10600] px-5 py-2.5 text-sm font-bold text-white">
          Trigger accident
        </button>
        <button type="button" onClick={reset} className="rounded-full border border-[#15120f]/20 px-4 py-2 text-sm font-semibold">
          Reset
        </button>
        {error && <span className="text-xs font-semibold text-red-700">{error}</span>}
      </div>

      <div className="rounded-2xl bg-[#15120f] px-6 py-5">
        <div className="relative h-20">
          <div className="absolute inset-x-0 top-9 h-8 rounded bg-white/10" />
          {alert && (
            <div
              className="absolute top-9 h-8 bg-amber-400/35"
              style={{ left: x(alert.warnFromKm), width: `calc(${x(alert.queueTailKm)} - ${x(alert.warnFromKm)})` }}
            >
              <span className="absolute -top-6 left-0 whitespace-nowrap text-[11px] font-bold text-amber-300">
                Warning zone, {alert.warningDistanceM} m
              </span>
            </div>
          )}
          {cars.map((c) => (
            <div key={c.id} className="absolute top-10 -ml-3 transition-all duration-1000 ease-linear" style={{ left: x(c.km) }}>
              <div className={`h-6 w-6 rounded-md ${c.speed < 10 ? "bg-[#e10600]" : c.speed < 60 ? "bg-amber-400" : "bg-[#f6ecdc]"}`} />
              <p className="mt-1 text-center text-[10px] text-white/70">{c.speed}</p>
            </div>
          ))}
        </div>
        <p className="mt-2 text-[11px] text-white/50">Traffic moves left to right. Numbers are km/h.</p>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="rounded-2xl border border-[#15120f]/10 bg-white p-5" aria-live="polite">
          <h2 className="text-sm font-bold uppercase tracking-widest text-[#6b645c]">Highway authority</h2>
          {alert ? (
            <div className="mt-3 rounded-xl border-l-4 border-[#e10600] bg-[#fdf1f0] p-4 text-sm">
              <p className="text-lg font-bold">Accident detected at {alert.segmentId}</p>
              <p className="mt-1">
                {alert.vehiclesStopped} vehicles stopped. Drivers from {alert.warningDistanceM} m behind are being warned
                automatically. Send a patrol.
              </p>
              <p className="mt-2 text-xs text-[#6b645c]">
                Stop to detection: {(alert.detectMs / 1000).toFixed(1)} s. Detected on {alert.detectedOn === "lambda" ? "AWS Lambda" : "this server"}.
              </p>
              <dl className="mt-3 space-y-2 text-xs">
                {(
                  [
                    ["Telegram to authority", alert.authority],
                    ["Telegram to drivers", alert.drivers],
                  ] as const
                ).map(([label, d]) => (
                  <div key={label} className="flex items-center gap-2">
                    <dt className="w-40 font-semibold">{label}</dt>
                    <dd className={`rounded-full px-2.5 py-1 font-semibold ${badge[d.status]}`}>{d.detail}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ) : (
            <p className="mt-3 text-sm text-[#6b645c]">
              {crashing ? "Watching the speeds..." : "No incident. Traffic is moving."}
            </p>
          )}
        </section>

        <section className="rounded-2xl border border-[#15120f]/10 bg-white p-5">
          <h2 className="text-sm font-bold uppercase tracking-widest text-[#6b645c]">Driver&apos;s phone, lock screen</h2>
          <div className="mx-auto mt-3 min-h-56 w-60 rounded-[2rem] border-8 border-[#15120f] bg-[#8d0300] p-3 text-white">
            <p className="mt-2 text-center text-4xl font-light">6:42</p>
            {alert && (
              <div className="mt-4 rounded-2xl bg-white p-3 text-[#15120f]">
                <p className="text-[10px] font-bold text-[#e10600]">EMERGENCY ALERT</p>
                <p className="mt-1 text-sm font-bold">{alert.messageEn}</p>
                <p className="mt-1 text-sm">{alert.messageHi}</p>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
