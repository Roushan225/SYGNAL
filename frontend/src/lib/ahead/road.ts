/** The road entered on the setup page, so messages and the incident name the place. */
export interface Road {
  highway: string;
  km: number;
  direction: string;
  place: string;
}

export const DIRECTIONS = ["Eastbound", "Westbound", "Northbound", "Southbound"];
export const DEFAULT_ROAD: Road = { highway: "NH-XX", km: 24, direction: "Southbound", place: "" };

/** Typed by a person and sent on to Telegram and Polly, so only plain words and numbers get through. */
export function parseRoad(input: unknown): Road | null {
  const r = (input ?? {}) as Record<string, unknown>;
  const clean = (v: unknown, max: number) => String(v ?? "").replace(/[^\p{L}\p{M}\p{N} .-]/gu, "").trim().slice(0, max);
  const highway = clean(r.highway, 20);
  const km = Math.round(Number(r.km) * 10) / 10;
  if (!highway || !(km >= 1 && km <= 2000)) return null;
  const direction = DIRECTIONS.includes(String(r.direction)) ? String(r.direction) : DEFAULT_ROAD.direction;
  return { highway, km, direction, place: clean(r.place, 40) };
}

export const roadLabel = (r: Road) => `${r.highway} km ${r.km} ${r.direction}${r.place ? `, near ${r.place}` : ""}`;
