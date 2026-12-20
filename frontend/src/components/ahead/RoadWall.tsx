"use client";

import { useEffect, useRef } from "react";
import { DEMO_SAFE_STOPS, safeStopBefore } from "@/lib/ahead/demo-road";

const FROM = 10;
const TO = 46;
/** kilometres of road a second, so 36 km of traffic can be watched at a glance */
const PACE = 0.95;
const HIT = 4;
const SIGNS: Record<string, string> = { "sim-stop-km18": "Parking", "sim-stop-km22": "Fuel, rest bay", "sim-stop-km27": "Police post", "sim-stop-km34": "Service plaza", "sim-stop-km42": "Toll, hospital" };

export type RoadState = { km: number; patrol: boolean } | null;
type Car = { km: number; v: number; lane: number; pace: number; off: number };

/** The whole road at night with simulated traffic. When there is an accident, the cars behind it stop. */
export default function RoadWall({ state }: { state: RoadState }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const live = useRef<RoadState>(state);
  useEffect(() => {
    live.current = state;
  }, [state]);

  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext("2d")!;
    const font = getComputedStyle(canvas).fontFamily;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let W = 0;
    let H = 0;
    let size = 1;

    // the road's line across the wall; y bends gently, like a real highway from a helicopter
    const at = (km: number) => {
      const u = (km - FROM) / (TO - FROM);
      return { x: W * (0.015 + 0.97 * u), y: H * (0.535 + 0.062 * Math.sin(u * 5.4 + 2.5) - 0.028 * Math.sin(u * 11 + 0.8)) };
    };
    const frame = (km: number) => {
      const p = at(km);
      const [a, b] = [at(km - 0.15), at(km + 0.15)];
      const angle = Math.atan2(b.y - a.y, b.x - a.x);
      return { ...p, angle };
    };
    /** a point beside the road's centre; up is the southbound side, as India drives on the left */
    const beside = (km: number, d: number) => {
      const f = frame(km);
      return { x: f.x + Math.sin(f.angle) * d, y: f.y - Math.cos(f.angle) * d, angle: f.angle };
    };
    const trace = (g: CanvasRenderingContext2D, d: number) => {
      g.beginPath();
      for (let km = FROM - 1; km <= TO + 1; km += 0.2) {
        const p = beside(km, d);
        if (km === FROM - 1) g.moveTo(p.x, p.y);
        else g.lineTo(p.x, p.y);
      }
    };
    const glow = (g: CanvasRenderingContext2D, x: number, y: number, r: number, rgb: string, a: number) => {
      const grad = g.createRadialGradient(x, y, 0, x, y, r);
      grad.addColorStop(0, `rgba(${rgb},${a})`);
      grad.addColorStop(1, `rgba(${rgb},0)`);
      g.fillStyle = grad;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    };

    // land, road and lamps do not move, so they are painted once
    const land = document.createElement("canvas");
    const fog = document.createElement("canvas");
    const seeded = (n: number) => {
      const s = Math.sin(n * 127.1) * 43758.5453;
      return s - Math.floor(s);
    };
    const paint = () => {
      const dpr = Math.min(devicePixelRatio || 1, 2);
      W = canvas.clientWidth;
      H = canvas.clientHeight;
      size = Math.max(0.8, Math.min(1.35, W / 1440));
      for (const c of [canvas, land]) {
        c.width = Math.round(W * dpr);
        c.height = Math.round(H * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const g = land.getContext("2d")!;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const sky = g.createLinearGradient(0, 0, 0, H);
      sky.addColorStop(0, "#07090e");
      sky.addColorStop(0.5, "#10151a");
      sky.addColorStop(1, "#07090d");
      g.fillStyle = sky;
      g.fillRect(0, 0, W, H);
      // woods seen from above: overlapping crowns, thick near the road, with dark clearings between
      const woods = Array.from({ length: 5200 }, (_, i) => {
        const km = FROM - 1 + seeded(i) * (TO - FROM + 2);
        const side = seeded(i + 0.3) < 0.5 ? -1 : 1;
        const away = (46 + seeded(i + 0.7) ** 1.5 * H * 0.5) * size;
        const p = beside(km, side * away);
        const clump = Math.sin(p.x / 71 + Math.sin(p.y / 53) * 2) + Math.sin(p.y / 47 + p.x / 190);
        return { ...p, away, clump, i };
      })
        .filter((t) => t.clump > -0.35 - seeded(t.i + 0.5) * 0.5)
        .sort((a, b) => a.y - b.y);
      for (const t of woods) {
        const lit = Math.max(0, 1 - t.away / (150 * size)); // what the road lamps reach
        const deep = Math.max(0, 1 - t.away / (H * 0.5));
        const r = (4 + seeded(t.i + 0.9) * 5.5) * size;
        g.fillStyle = "rgba(3,5,7,0.55)";
        g.beginPath();
        g.arc(t.x + 1.5, t.y + 3 * size, r, 0, 7);
        g.fill();
        for (let k = 0; k < 4; k++) {
          const turn = seeded(t.i + k * 1.7) * 6.3;
          const tone = seeded(t.i + k * 2.3) * 0.5 + k * 0.16;
          g.fillStyle = `rgb(${11 + 5 * tone + 34 * lit * tone},${16 + 9 * tone * deep + 25 * lit * tone},${17 + 5 * tone + 10 * lit * tone})`;
          g.beginPath();
          g.arc(t.x + Math.cos(turn) * r * 0.4, t.y + Math.sin(turn) * r * 0.4 - k * 0.8 * size, r * (0.78 - k * 0.14), 0, 7);
          g.fill();
        }
      }
      // the words above and below need a quiet ground
      const quiet = g.createLinearGradient(0, 0, 0, H);
      quiet.addColorStop(0, "rgba(8,10,15,0.94)");
      quiet.addColorStop(0.34, "rgba(8,10,15,0.12)");
      quiet.addColorStop(0.68, "rgba(8,10,15,0.12)");
      quiet.addColorStop(1, "rgba(8,10,15,0.96)");
      g.fillStyle = quiet;
      g.fillRect(0, 0, W, H);
      g.lineCap = "round";
      trace(g, 0);
      g.strokeStyle = "#0a0c10";
      g.lineWidth = 66 * size;
      g.stroke();
      for (const d of [15, -15]) {
        trace(g, d * size);
        g.strokeStyle = "#161a21";
        g.lineWidth = 25 * size;
        g.stroke();
        for (const edge of [11.5, -11.5]) {
          trace(g, (d + edge) * size);
          g.strokeStyle = "rgba(246,236,220,0.3)";
          g.lineWidth = 1;
          g.stroke();
        }
        trace(g, d * size);
        g.setLineDash([9, 13]);
        g.strokeStyle = "rgba(246,236,220,0.26)";
        g.stroke();
        g.setLineDash([]);
      }
      g.globalCompositeOperation = "lighter";
      for (let km = FROM; km <= TO; km += 1.5) {
        const p = beside(km, 0);
        glow(g, p.x, p.y, 70 * size, "255,160,70", 0.13);
        glow(g, p.x, p.y, 4 * size, "255,214,150", 0.9);
      }
      g.globalCompositeOperation = "source-over";
      g.textAlign = "center";
      for (let km = 10; km <= 46; km += 4) {
        if (km === 10 || km === 46) continue;
        const p = beside(km, -52 * size);
        g.font = `500 ${14 * size}px ${font}`;
        g.fillStyle = "rgba(246,236,220,0.5)";
        g.fillText(`km ${km}`, p.x, p.y + 4);
      }
      fog.width = fog.height = 256;
      glow(fog.getContext("2d")!, 128, 128, 128, "176,188,208", 0.34);
    };
    paint();
    const watch = new ResizeObserver(paint);
    watch.observe(canvas);

    const down: Car[] = Array.from({ length: 24 }, (_, i) => ({ km: FROM + ((i + seeded(i + 5) * 0.8) * (TO - FROM)) / 24, v: PACE, lane: i % 3 === 0 ? -1 : 1, pace: 0.88 + seeded(i + 9) * 0.24, off: 0 }));
    const up: Car[] = Array.from({ length: 17 }, (_, i) => ({ km: FROM + ((i + seeded(i + 40) * 0.8) * (TO - FROM)) / 17, v: PACE, lane: i % 3 === 0 ? -1 : 1, pace: 0.88 + seeded(i + 60) * 0.24, off: 0 }));

    const lights = (km: number, d: number, way: 1 | -1, body: string, beam: string, alpha = 1) => {
      const p = beside(km, d);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle + (way === 1 ? 0 : Math.PI));
      ctx.globalCompositeOperation = "lighter";
      const cone = ctx.createLinearGradient(5, 0, 54 * size, 0);
      cone.addColorStop(0, `rgba(${beam},0.8)`);
      cone.addColorStop(1, `rgba(${beam},0)`);
      ctx.fillStyle = cone;
      ctx.beginPath();
      ctx.moveTo(5 * size, -2 * size);
      ctx.lineTo(54 * size, -9 * size);
      ctx.lineTo(54 * size, 9 * size);
      ctx.lineTo(5 * size, 2 * size);
      ctx.fill();
      ctx.globalCompositeOperation = "source-over";
      ctx.fillStyle = body;
      ctx.beginPath();
      ctx.roundRect(-6 * size, -3 * size, 12 * size, 6 * size, 2);
      ctx.fill();
      ctx.fillStyle = "#ff3226";
      ctx.fillRect(-7 * size, -3 * size, 2, 6 * size);
      ctx.restore();
    };
    const sign = (km: number, title: string, color: string, lift: number, note?: string) => {
      const foot = beside(km, 34 * size);
      const top = foot.y - lift * size;
      ctx.strokeStyle = color;
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(foot.x, foot.y);
      ctx.lineTo(foot.x, top + 8);
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.textAlign = "center";
      ctx.fillStyle = color;
      ctx.font = `600 ${(note ? 19 : 14) * size}px ${font}`;
      ctx.fillText(title, foot.x, top - (note ? 19 : 0) * size);
      if (note) {
        ctx.font = `500 ${14 * size}px ${font}`;
        ctx.fillText(note, foot.x, top);
      }
    };

    let raf = 0;
    let last = performance.now();
    let since = 0; // seconds the accident has been on the wall
    let patrol = 0;
    let was: number | null = null;
    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      const dt = Math.min((now - last) / 1000, 0.1);
      last = now;
      const a = live.current;
      const stop = a && safeStopBefore(a.km);
      if ((a?.km ?? null) !== was) {
        was = a?.km ?? null;
        since = 0;
        patrol = 0;
      }
      if (a) since += dt;
      if (a?.patrol) patrol = Math.min(1, patrol + dt / 6);
      const red = a ? Math.min(1, since / 0.8) : 0;

      // the cars behind line up at the safe stop; the ones ahead drive on
      const order = [...down].sort((x, y) => y.km - x.km);
      let slot = 0;
      for (const car of order) {
        const limit = a && car.km < a.km ? (stop ? stop.km : a.km - 1.6) - slot * 0.42 : Infinity;
        const held = a && car.km < a.km - 0.05;
        // a car already past the stop becomes part of the jam
        const passed = held && stop && car.km > stop.km + 0.1;
        const goal = passed ? a.km - 0.2 : limit;
        if (held && !passed) slot++;
        const want = held ? Math.max(0, Math.min(PACE * car.pace, (goal - car.km) * 0.7)) : PACE * car.pace;
        car.v += (want - car.v) * Math.min(1, dt * 2.6);
        car.off += ((passed ? 1 : 0) - car.off) * Math.min(1, dt * 2);
        if (!still) car.km += car.v * dt;
        if (car.km > TO + 1 && !a) car.km = Math.min(FROM - 1, ...down.map((c) => c.km - 0.9));
      }
      for (const car of up) {
        if (!still) car.km -= PACE * car.pace * dt;
        if (car.km < FROM - 1) car.km = TO + 1;
      }

      ctx.clearRect(0, 0, W, H);
      ctx.drawImage(land, 0, 0, W, H);

      if (a) {
        // the closed stretch glows
        ctx.save();
        ctx.beginPath();
        const from = stop?.km ?? a.km - 2;
        for (let km = from; km <= a.km; km += 0.1) {
          const p = beside(km, 15 * size);
          if (km === from) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        }
        ctx.strokeStyle = `rgba(255,52,38,${0.36 * red})`;
        ctx.lineWidth = 25 * size;
        ctx.stroke();
        const p = beside(a.km, 15 * size);
        ctx.globalCompositeOperation = "lighter";
        glow(ctx, p.x, p.y, 210 * size, "255,44,30", 0.42 * red);
        ctx.globalCompositeOperation = "source-over";
        for (let i = 0; i < 3; i++) {
          const r = ((since * 0.42 + i / 3) % 1) * 130 * size;
          ctx.strokeStyle = `rgba(255,90,74,${(1 - r / (130 * size)) * 0.8 * red})`;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(p.x, p.y, r, 0, 7);
          ctx.stroke();
        }
        ctx.restore();
        for (let i = 0; i < HIT; i++) lights(a.km - i * 0.36, (i % 2 ? 9 : 20) * size, 1, "#ff5446", "255,120,90", red * 0.95);
      }

      for (const car of down) {
        const behind = a && car.km < a.km;
        lights(car.km, (15 + car.lane * 5.8) * size, 1, behind && car.v < PACE * 0.6 ? "#ffc46b" : "#dfe3ea", "255,226,170", 1 - car.off);
      }
      for (const car of up) lights(car.km, (-15 - car.lane * 5.8) * size, -1, "#aeb4bf", "255,226,170", 0.75);

      if (a?.patrol) {
        const post = DEMO_SAFE_STOPS.filter((s) => s.category === "police").sort((x, y) => Math.abs(x.km - a.km) - Math.abs(y.km - a.km))[0];
        if (post) {
          const ease = patrol * patrol * (3 - 2 * patrol);
          const km = post.km + (a.km + (post.km > a.km ? 0.5 : -1.9) - post.km) * ease;
          const way = post.km > a.km ? -1 : 1;
          const blue = Math.floor(now / 160) % 2 === 0;
          const q = beside(km, way * 15 * size);
          ctx.globalCompositeOperation = "lighter";
          glow(ctx, q.x, q.y, 58 * size, blue ? "70,150,255" : "255,60,50", 0.75);
          ctx.globalCompositeOperation = "source-over";
          lights(km, way * 15 * size, way, blue ? "#8fd0ff" : "#ffffff", "190,220,255");
        }
      }

      // fog banks drift over the low middle of the road
      ctx.globalCompositeOperation = "screen";
      for (let i = 0; i < 7; i++) {
        const p = at(17 + i * 2.6 + Math.sin(now / 9000 + i * 2) * 1.1);
        const w = (300 + 90 * Math.sin(i * 3.1)) * size;
        ctx.globalAlpha = 0.34 + 0.08 * Math.sin(now / 5000 + i);
        ctx.drawImage(fog, p.x - w, p.y - w * 0.36 + Math.sin(now / 7000 + i) * 9, w * 2, w * 0.72);
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";

      for (const s of DEMO_SAFE_STOPS) {
        const police = s.category === "police";
        const chosen = stop?.id === s.id;
        sign(s.km, chosen ? "Safe stop" : SIGNS[s.id] ?? s.name, chosen ? "#ffc46b" : police ? "#7cc4ff" : "rgba(246,236,220,0.66)", chosen ? 26 : 22);
      }
      if (a) sign(a.km, "Accident", "#ff6a5c", 64, `km ${a.km}`);
    };
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      watch.disconnect();
    };
  }, []);

  return <canvas ref={ref} role="img" aria-label={state ? `The road at night. Traffic has stopped at kilometre ${state.km}.` : "The road at night with traffic moving."} />;
}
