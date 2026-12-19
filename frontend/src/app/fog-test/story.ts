// The scripted story. `t` is its position in seconds; scrolling moves it. Car one has no warning; the car behind gets one.
export type Frame = {
  speed: number; // km/h
  distance: number; // metres from the driver's eye to the back of the truck
  wreck: boolean;
  crack: number;
  black: number;
  /** progress through the tower shot, or -1 when in a driver's seat */
  shot: number;
  alert: boolean;
  caption: string;
};

export const IMPACT = 5.3;
export const TOWER = 7;
const TOWER_END = 21;
/** story time added before the second car, for the tower shot */
const LATER = 13;
export const ALERT = 10.4 + LATER;
export const CUT = 17.5 + LATER;
export const END = 29 + LATER;

const clamp = (v: number) => Math.min(Math.max(v, 0), 1);
const base = { wreck: false, crack: 0, black: 0, shot: -1, alert: false, caption: "" };

export function frameAt(t: number): Frame {
  // car one: sees the tail lights, brakes too late
  if (t < 3.6) return { ...base, speed: 58, distance: 80 - 16 * t };
  if (t < IMPACT) {
    const u = t - 3.6;
    return { ...base, speed: (16 - 4.7 * u) * 3.6, distance: 22.4 - 16 * u + 2.35 * u * u };
  }
  if (t < TOWER) {
    const u = t - IMPACT;
    return {
      ...base,
      speed: 0,
      distance: 2.15 - 0.25 * clamp(u * 12),
      crack: 1,
      black: clamp((u - 0.9) / 0.5),
    };
  }
  // the camera leaves the car: crash detected, warning sent out by a tower
  if (t < TOWER_END) {
    const u = (t - TOWER) / (TOWER_END - TOWER);
    return {
      ...base,
      wreck: true,
      speed: 0,
      distance: 40,
      shot: u,
      black: Math.max(1 - clamp(u / 0.08), clamp((u - 0.93) / 0.07)),
      caption: [
        { until: 0.18, line: "The tower only collects each phone's coordinates." },
        { until: 0.34, line: "Slowing or stopped: the coordinates barely move, or not at all." },
        { until: 0.5, line: "The coordinates go to SYGNAL, on AWS." },
        { until: 0.66, line: "AWS Lambda detects the accident." },
        { until: 0.82, line: "The warning goes back through the tower." },
        { until: 2, line: "Only the phones behind are warned." },
      ].find((step) => u < step.until)!.line,
    };
  }
  if (t < 9 + LATER) return { ...base, speed: 0, distance: 1.9, black: 1, caption: "Behind, another car is coming." };
  // car two: warned while the accident is still far out of sight
  if (t < CUT) {
    const u = t - 9 - LATER;
    const slowing = clamp((t - ALERT - 1) / 5);
    return {
      ...base,
      wreck: true,
      speed: 58 - 26 * slowing,
      distance: 322 - 13 * u,
      black: 1 - clamp(u / 0.7),
      alert: t >= ALERT,
      caption: t < ALERT ? "It cannot see anything yet." : "",
    };
  }
  const u = Math.min((t - CUT) / 7, 1);
  const dip = t - CUT < 0.5 ? 1 - (t - CUT) / 0.5 : 0;
  return {
    ...base,
    wreck: true,
    speed: 32 * (1 - u),
    distance: 14 + 31 * (1 - u) * (1 - u),
    black: dip,
    alert: t < CUT + 4.5,
    caption: t > 27 + LATER ? "SYGNAL warns the cars behind." : t > 24.7 + LATER ? "Stopped in time." : "",
  };
}

// metres driven up to each moment, so the road moves exactly as far as you scroll
const STEP = 0.05;
const ROAD = Array.from({ length: Math.ceil(END / STEP) + 1 }, (_, i) => frameAt(i * STEP).speed / 3.6).reduce<number[]>(
  (sum, speed) => [...sum, (sum[sum.length - 1] ?? 0) + speed * STEP],
  []
);

export const travelAt = (t: number) => ROAD[Math.min(Math.max(Math.round(t / STEP), 0), ROAD.length - 1)];
