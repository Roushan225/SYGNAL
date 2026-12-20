/**
 * Sudden-stop detector for the accident demo (design: team PDFs, part 2).
 * Readings are anonymous vehicle pings. Two or more vehicles falling from >= 60 km/h to
 * < 10 km/h close together, in the same direction, raise an alert with no operator approval.
 * State is in memory, so it lives in one server process. All thresholds are estimates.
 * Detection runs on AWS Lambda when AHEAD_DETECTOR_FUNCTION is set, and here otherwise.
 */
import crypto from "node:crypto";
import { InvokeCommand, LambdaClient } from "@aws-sdk/client-lambda";
import { detectorCredentials } from "./detector-credentials";

export interface VehicleReading {
  vehicleId: string;
  km: number;
  speedKmh: number;
  observedAt: number;
}

export interface Delivery {
  status: "sent" | "failed" | "not_configured";
  detail: string;
}

export interface AccidentAlert {
  alertId: string;
  segmentId: string;
  queueTailKm: number;
  warnFromKm: number;
  warningDistanceM: number;
  vehiclesStopped: number;
  messageEn: string;
  messageHi: string;
  /** From the first stopped reading to detection, in our simulator only. */
  detectMs: number;
  detectedAt: number;
  /** Where detection ran: AWS Lambda, or this server when Lambda is off or unreachable. */
  detectedOn: "lambda" | "app";
  /** The same stretch was already alerted less than a minute ago. */
  repeat?: boolean;
  authority: Delivery;
  drivers: Delivery;
}

const FAST = 60;
const STOPPED = 10;
const FAST_MEMORY_MS = 15_000;
const STOP_WINDOW_MS = 10_000;
const CLUSTER_KM = 0.15;
const MIN_VEHICLES = 2;
const WARNING_M = 300;

interface Track {
  km: number;
  lastFastAt: number;
  stoppedAt: number | null;
}

interface DetectorState {
  tracks: Map<string, Track>;
  alert: AccidentAlert | null;
  recent: VehicleReading[];
  busy: boolean;
}

declare global {
  var __aheadAccidentState: DetectorState | undefined;
}

function state(): DetectorState {
  globalThis.__aheadAccidentState ??= { tracks: new Map(), alert: null, recent: [], busy: false };
  return globalThis.__aheadAccidentState;
}

export function getAlert() {
  return state().alert;
}

export function resetDetector() {
  globalThis.__aheadAccidentState = { tracks: new Map(), alert: null, recent: [], busy: false };
}

async function send(url: string | undefined, detail: object): Promise<Delivery> {
  if (!url?.trim()) return { status: "not_configured", detail: "No n8n webhook set" };
  try {
    const res = await fetch(url.trim(), {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-fogwarn-secret": process.env.N8N_WEBHOOK_SECRET?.trim() ?? "",
      },
      body: JSON.stringify({ detail }),
      signal: AbortSignal.timeout(6000),
    });
    return res.ok
      ? { status: "sent", detail: `n8n accepted it (HTTP ${res.status})` }
      : { status: "failed", detail: `n8n answered HTTP ${res.status}` };
  } catch {
    return { status: "failed", detail: "n8n could not be reached" };
  }
}

type Warned = Pick<AccidentAlert, "alertId" | "segmentId" | "warningDistanceM" | "vehiclesStopped" | "messageEn" | "messageHi">;

/** What the n8n workflows turn into a Telegram message. */
function webhookDetail(alert: Warned) {
  return {
    alert_id: alert.alertId,
    level: "CRITICAL",
    segment_id: alert.segmentId,
    warning_distance_m: alert.warningDistanceM,
    confidence: 0.85,
    vehicles_stopped: alert.vehiclesStopped,
    message_en: alert.messageEn,
    message_hi: alert.messageHi,
    by: "automatic (no operator approval)",
    simulated: true,
  };
}

/** The control room's alert on Telegram, through n8n. */
export function warnAuthority(alert: Warned): Promise<Delivery> {
  return send(process.env.N8N_AUTHORITY_WEBHOOK_URL, { ...webhookDetail(alert), audience: "highway_authority" });
}

/** The driver's warning on Telegram, through n8n. */
export function warnDriver(alert: Warned): Promise<Delivery> {
  return send(process.env.N8N_DRIVER_WEBHOOK_URL, { ...webhookDetail(alert), audience: "drivers" });
}

type LambdaAlert = Omit<AccidentAlert, "detectedAt" | "detectedOn" | "authority" | "drivers" | "alertId"> & {
  alertId: string | null;
};

/** The Lambda keeps no memory of its own, so it gets the last few seconds of readings each time. */
async function askLambda(name: string, readings: VehicleReading[], notify: boolean): Promise<AccidentAlert | null> {
  const client = new LambdaClient({
    region: process.env.AHEAD_DETECTOR_REGION ?? "ap-south-1",
    // not the team's AWS keys in the env file, which belong to another account
    credentials: detectorCredentials(),
  });
  const res = await client.send(
    new InvokeCommand({ FunctionName: name, Payload: Buffer.from(JSON.stringify({ readings, send: notify })) }),
    { abortSignal: AbortSignal.timeout(16_000) }
  );
  if (res.FunctionError) throw new Error(`Lambda error: ${res.FunctionError}`);
  const out = JSON.parse(Buffer.from(res.Payload ?? []).toString()) as {
    alert: LambdaAlert | null;
    delivery: { authority: Delivery; drivers: Delivery } | null;
  };
  if (!out.alert) return null;
  const skipped: Delivery = notify
    ? { status: "sent", detail: "Already sent less than a minute ago" }
    : { status: "not_configured", detail: "Messages are off for this run" };
  return {
    ...out.alert,
    alertId: out.alert.alertId ?? `acc-repeat-${crypto.randomUUID().slice(0, 8)}`,
    detectedAt: Date.now(),
    detectedOn: "lambda",
    repeat: out.alert.alertId === null,
    authority: out.delivery?.authority ?? skipped,
    drivers: out.delivery?.drivers ?? skipped,
  };
}

/** Returns the alert only when these readings newly raise one. `notify: false` detects without messaging anyone. */
export async function ingestReadings(readings: VehicleReading[], notify = true): Promise<AccidentAlert | null> {
  const s = state();
  const latest = Math.max(...readings.map((r) => r.observedAt));
  s.recent = [...s.recent, ...readings].filter((r) => latest - r.observedAt <= FAST_MEMORY_MS).slice(-500);
  if (s.alert || s.busy) return null;

  s.busy = true; // one check at a time, so a slow call cannot raise a second alert
  try {
    const lambdaName = process.env.AHEAD_DETECTOR_FUNCTION?.trim();
    if (lambdaName) {
      try {
        const alert = await askLambda(lambdaName, s.recent, notify);
        // ignore the answer if Reset was pressed while waiting
        if (!alert || state() !== s) return null;
        s.alert = alert;
        return alert;
      } catch (err) {
        console.error("Lambda detector unavailable, detecting here:", err instanceof Error ? err.message : err);
      }
    }
    return await detectHere(s.recent, notify);
  } finally {
    s.busy = false;
  }
}

async function detectHere(readings: VehicleReading[], notify: boolean): Promise<AccidentAlert | null> {
  const s = state();
  for (const r of readings) {
    const track = s.tracks.get(r.vehicleId) ?? { km: r.km, lastFastAt: 0, stoppedAt: null };
    track.km = r.km;
    if (r.speedKmh >= FAST) {
      track.lastFastAt = r.observedAt;
      track.stoppedAt = null;
    } else if (
      r.speedKmh < STOPPED &&
      track.stoppedAt === null &&
      r.observedAt - track.lastFastAt <= FAST_MEMORY_MS
    ) {
      track.stoppedAt = r.observedAt;
    }
    s.tracks.set(r.vehicleId, track);
  }
  if (s.alert) return null;

  const now = Math.max(...readings.map((r) => r.observedAt));
  const stopped = [...s.tracks.values()]
    .filter((t) => t.stoppedAt !== null && now - t.stoppedAt <= STOP_WINDOW_MS)
    .sort((a, b) => a.km - b.km);
  // the upstream-most group of stopped vehicles is the queue tail
  const cluster = stopped.filter((t) => t.km - stopped[0].km <= CLUSTER_KM);
  if (cluster.length < MIN_VEHICLES) return null;

  const tail = cluster[0].km;
  const piece = (Math.floor(tail * 10) / 10).toFixed(1);
  const alert: AccidentAlert = {
    alertId: `acc-${crypto.randomUUID().slice(0, 8)}`,
    segmentId: `A1-E-${piece}`,
    queueTailKm: tail,
    warnFromKm: tail - WARNING_M / 1000,
    warningDistanceM: WARNING_M,
    vehiclesStopped: cluster.length,
    messageEn: `Accident ${WARNING_M} m ahead. Traffic has stopped in fog. Slow down now.`,
    messageHi: `${WARNING_M} मीटर आगे दुर्घटना। धुंध में ट्रैफिक रुका हुआ है। अभी गति धीमी करें।`,
    detectMs: now - Math.min(...cluster.map((t) => t.stoppedAt as number)),
    detectedAt: Date.now(),
    detectedOn: "app",
    authority: { status: "not_configured", detail: "Sending" },
    drivers: { status: "not_configured", detail: "Sending" },
  };
  s.alert = alert; // set before awaiting so a second batch cannot raise a duplicate
  if (!notify) {
    alert.authority = alert.drivers = { status: "not_configured", detail: "Messages are off for this run" };
    return alert;
  }

  const detail = webhookDetail(alert);
  [alert.authority, alert.drivers] = await Promise.all([
    send(process.env.N8N_AUTHORITY_WEBHOOK_URL, { ...detail, audience: "highway_authority" }),
    send(process.env.N8N_DRIVER_WEBHOOK_URL, { ...detail, audience: "drivers" }),
  ]);
  return alert;
}
