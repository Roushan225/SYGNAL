// Shared scroll state. Written by the scroll listener, read every frame by the scene and the overlay.
// Plain mutable object on purpose: no React re-renders during scroll.
export const story = {
  target: 0, // raw scroll progress, 0..1
  p: 0, // smoothed progress used by everything
  travel: 0, // distance driven in metres (derived from p)
  ready: false, // hero car loaded
  listeners: new Set<() => void>(),
};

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
