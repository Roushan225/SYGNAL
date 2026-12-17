// Shared scroll state. Written by the scroll listener, read every frame by the scene and the overlay.
// Plain mutable object on purpose: no React re-renders during scroll.
export const story = {
  target: 0, // raw scroll progress, 0..1
  p: 0, // smoothed progress used by everything
  travel: 0, // distance driven in metres (derived from p)
  lift: 0, // 0 = behind the car, 1 = high overview
  carScale: 1, // cars are drawn larger in the overview so they can be seen
  labels: {} as Record<string, { x: number; y: number; z: number }>, // screen positions of 3D labels, 0..1
  ready: false, // hero car loaded
  listeners: new Set<() => void>(),
  scrollTo: null as ((target: string | number) => void) | null,
};

export function navigateTo(target: string | number) {
  if (story.scrollTo) {
    story.scrollTo(target);
    return;
  }
  if (typeof target === "number") {
    window.scrollTo({ top: target, behavior: "smooth" });
  } else {
    const el = document.querySelector(target);
    el?.scrollIntoView({ behavior: "smooth" });
  }
}

export function smooth(a: number, b: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

export function clamp01(x: number) {
  return Math.min(1, Math.max(0, x));
}

export function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t;
}

export function setReady() {
  story.ready = true;
  story.listeners.forEach((l) => l());
}

// Visibility in metres along the scroll: clear-ish at the start, then 60, 50, 40 and 30 m.
const STOPS: [number, number][] = [
  [0, 110], [0.18, 110], [0.3, 60], [0.35, 60], [0.41, 50], [0.45, 50], [0.5, 40], [0.54, 40], [0.58, 30], [0.62, 30], [0.74, 800], [1, 800],
];

export function visibilityAt(p: number) {
  for (let i = 1; i < STOPS.length; i++) {
    const [p1, v1] = STOPS[i];
    if (p <= p1) {
      const [p0, v0] = STOPS[i - 1];
      const t = p1 === p0 ? 1 : (p - p0) / (p1 - p0);
      return v0 + (v1 - v0) * (t * t * (3 - 2 * t));
    }
  }
  return STOPS[STOPS.length - 1][1];
}

// Exponential-squared fog: contrast falls to about 5% at the visibility distance.
export function densityFor(visibility: number) {
  return 1.73 / visibility;
}
