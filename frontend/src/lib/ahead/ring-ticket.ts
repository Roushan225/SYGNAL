import crypto from "node:crypto";

/**
 * Proof that the detector raised an alert, carried by the browser until the car behind is warned.
 * A hosted site may run several servers, so the alert cannot be looked up in one server's memory.
 */
export interface RingTicket {
  alertId: string;
  segmentId: string;
  warningDistanceM: number;
  vehiclesStopped: number;
  messageEn: string;
  messageHi: string;
  expiresAt: number;
}

const sign = (body: string) => {
  const secret = process.env.AHEAD_SESSION_SECRET || (process.env.NODE_ENV === "production" ? "" : "dev-only-ring-secret");
  if (!secret) throw new Error("AHEAD_SESSION_SECRET must be set in production.");
  return crypto.createHmac("sha256", secret).update(`ring:${body}`).digest("base64url");
};

export function makeTicket(alert: Omit<RingTicket, "expiresAt">): string {
  const { alertId, segmentId, warningDistanceM, vehiclesStopped, messageEn, messageHi } = alert;
  const body = Buffer.from(JSON.stringify({ alertId, segmentId, warningDistanceM, vehiclesStopped, messageEn, messageHi, expiresAt: Date.now() + 3 * 60_000 })).toString("base64url");
  return `${body}.${sign(body)}`;
}

export function readTicket(ticket: unknown): RingTicket | null {
  if (typeof ticket !== "string") return null;
  const [body, signature] = ticket.split(".");
  if (!body || !signature) return null;
  const given = Buffer.from(signature);
  const expected = Buffer.from(sign(body));
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return null;
  const alert = JSON.parse(Buffer.from(body, "base64url").toString()) as RingTicket;
  return alert.expiresAt > Date.now() ? alert : null;
}
