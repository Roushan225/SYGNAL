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
  /** how far the closing title has come up, 0 to 1 */
  title: number;
  caption: string;
};

/** both cars cruise at this speed; the detector only counts cars that were doing 60 km/h or more */
export const CRUISE = 72;
const V = CRUISE / 3.6;
export const BRAKE = 5.2;
/** metres left when the first driver brakes, and how hard the wet road lets them (m/s²) */
const BRAKE_GAP = 24;
const GRIP = 6;
/** metres from the driver's eye to the truck when the bonnet touches it */
const TOUCH = 2.15;
export const IMPACT = BRAKE + (V - Math.sqrt(V * V - 2 * GRIP * (BRAKE_GAP - TOUCH))) / GRIP;
/** black and silent from just after the impact until here */
export const TOWER = IMPACT + 3;
const TOWER_END = TOWER + 22;
/** the camera has flown into the car behind; now we sit in it. Same road, same fog, same speed */
const SECOND = TOWER_END + 0.6;
export const ALERT = SECOND + 2;
/** the phone rings this long, then the voice speaks */
export const RING = 1.6;
export const CUT = ALERT + 7;
/** stopped in time, then the closing title */
const TITLE = CUT + 9.6;
export const END = TITLE + 6;

const clamp = (v: number) => Math.min(Math.max(v, 0), 1);
const base = { wreck: false, crack: 0, black: 0, shot: -1, alert: false, title: 0, caption: "" };

export function frameAt(t: number): Frame {
  // car one: sees the tail lights, brakes too late
  if (t < BRAKE) return { ...base, speed: CRUISE, distance: BRAKE_GAP + V * (BRAKE - t) };
  if (t < IMPACT) {
    const u = t - BRAKE;
    return { ...base, speed: (V - GRIP * u) * 3.6, distance: BRAKE_GAP - V * u + (GRIP / 2) * u * u };
  }
  if (t < TOWER) {
    const u = t - IMPACT;
    return {
      ...base,
      speed: 0,
      distance: TOUCH - 0.25 * clamp(u * 12),
      crack: 1,
      black: clamp((u - 0.4) / 0.08),
      caption: u > 1.5 ? "Nobody warned this driver." : "",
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
      black: Math.max(1 - clamp(u / 0.08), clamp((u - 0.975) / 0.02)),
      caption: [
        { until: 0.15, line: "The tower only collects each phone's coordinates." },
        { until: 0.29, line: "Slowing or stopped: the coordinates barely move, or not at all." },
        { until: 0.41, line: "The coordinates go to SYGNAL." },
        { until: 0.55, line: "SYGNAL detects the accident." },
        { until: 0.7, line: "The warning goes back through the tower." },
        { until: 2, line: "Only the cars behind are warned." },
      ].find((step) => u < step.until)!.line,
    };
  }
  if (t < SECOND) return { ...base, speed: 0, distance: 1.9, black: 1, caption: "" };
  // car two: warned while the accident is still far out of sight
  if (t < CUT) {
    const u = t - SECOND;
    const slowing = clamp((t - ALERT - 1) / 5);
    return {
      ...base,
      wreck: true,
      speed: CRUISE - (CRUISE - 32) * slowing,
      distance: 302 + V * (ALERT - t),
      black: 1 - clamp(u / 0.5),
      alert: t >= ALERT,
      caption: t < ALERT ? "Now you are in the car behind." : "",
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
    title: clamp((t - TITLE) / 1.2),
    caption: t > CUT + 7.2 && t < TITLE ? "Stopped in time." : "",
  };
}

// metres driven up to each moment, so the road moves exactly as far as you scroll
const STEP = 0.05;
const ROAD = Array.from({ length: Math.ceil(END / STEP) + 1 }, (_, i) => frameAt(i * STEP).speed / 3.6).reduce<number[]>(
  (sum, speed) => [...sum, (sum[sum.length - 1] ?? 0) + speed * STEP],
  []
);

export const travelAt = (t: number) => ROAD[Math.min(Math.max(Math.round(t / STEP), 0), ROAD.length - 1)];
