// Sudden-stop detector (AWS Lambda). Input: recent anonymous vehicle readings for one direction.
// Two or more vehicles falling from >= 60 km/h to < 10 km/h close together raise an alert.
// Thresholds are estimates and match frontend/src/lib/ahead/accident.ts.
const FAST = 60;
const STOPPED = 10;
const FAST_MEMORY_MS = 15_000;
const STOP_WINDOW_MS = 10_000;
const CLUSTER_KM = 0.15;
const MIN_VEHICLES = 2;
const WARNING_M = 300;

export function detect(readings) {
  const valid = readings
    .filter((r) => typeof r?.vehicleId === "string" && [r.km, r.speedKmh, r.observedAt].every(Number.isFinite))
    .sort((a, b) => a.observedAt - b.observedAt);
  if (valid.length === 0) return null;

  const tracks = new Map();
  for (const r of valid) {
    const t = tracks.get(r.vehicleId) ?? { km: r.km, lastFastAt: null, stoppedAt: null };
    t.km = r.km;
    if (r.speedKmh >= FAST) {
      t.lastFastAt = r.observedAt;
      t.stoppedAt = null;
    } else if (r.speedKmh < STOPPED && t.stoppedAt === null && t.lastFastAt !== null
      && r.observedAt - t.lastFastAt <= FAST_MEMORY_MS) {
      t.stoppedAt = r.observedAt;
    }
    tracks.set(r.vehicleId, t);
  }

  const now = valid[valid.length - 1].observedAt;
  const stopped = [...tracks.values()]
    .filter((t) => t.stoppedAt !== null && now - t.stoppedAt <= STOP_WINDOW_MS)
    .sort((a, b) => a.km - b.km);
  const cluster = stopped.filter((t) => t.km - stopped[0].km <= CLUSTER_KM);
  if (cluster.length < MIN_VEHICLES) return null;

  const tail = cluster[0].km;
  return {
    level: "CRITICAL",
    segmentId: `A1-E-${(Math.floor(tail * 10) / 10).toFixed(1)}`,
    queueTailKm: tail,
    warnFromKm: Number((tail - WARNING_M / 1000).toFixed(3)),
    warningDistanceM: WARNING_M,
    vehiclesStopped: cluster.length,
    detectMs: now - Math.min(...cluster.map((t) => t.stoppedAt)),
    messageEn: `Accident ${WARNING_M} m ahead. Traffic has stopped in fog. Slow down now.`,
    messageHi: `${WARNING_M} मीटर आगे दुर्घटना। धुंध में ट्रैफिक रुका हुआ है। अभी गति धीमी करें।`,
  };
}

// One alert per road piece per cooldown, so repeated readings do not send repeated warnings.
const COOLDOWN_S = 60;

async function saveOnce(alert) {
  // loaded here so the detection tests run without the AWS SDK installed
  const { DynamoDBClient, PutItemCommand } = await import("@aws-sdk/client-dynamodb");
  const now = Math.floor(Date.now() / 1000);
  const alertId = `acc-${crypto.randomUUID().slice(0, 8)}`;
  try {
    await new DynamoDBClient({}).send(new PutItemCommand({
      TableName: process.env.ALERTS_TABLE ?? "sygnal-alerts",
      Item: {
        segmentId: { S: alert.segmentId },
        alertId: { S: alertId },
        createdAt: { S: new Date().toISOString() },
        expiresAt: { N: String(now + COOLDOWN_S) },
        vehiclesStopped: { N: String(alert.vehiclesStopped) },
        warnFromKm: { N: String(alert.warnFromKm) },
      },
      // the table deletes expired rows late, so also compare the time here
      ConditionExpression: "attribute_not_exists(segmentId) OR expiresAt < :now",
      ExpressionAttributeValues: { ":now": { N: String(now) } },
    }));
    return { alertId, duplicate: false };
  } catch (err) {
    if (err.name === "ConditionalCheckFailedException") return { alertId: null, duplicate: true };
    throw err;
  }
}

// setting names are matched without regard to case
const setting = (name) => Object.entries(process.env).find(([k]) => k.toLowerCase() === name)?.[1]?.trim();

async function send(url, detail) {
  if (!url) return { status: "not_configured", detail: "No n8n webhook set" };
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", "x-fogwarn-secret": setting("webhook_secret") ?? "" },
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

async function notify(alert) {
  const detail = {
    alert_id: alert.alertId,
    level: alert.level,
    segment_id: alert.segmentId,
    warning_distance_m: alert.warningDistanceM,
    confidence: 0.85,
    vehicles_stopped: alert.vehiclesStopped,
    message_en: alert.messageEn,
    message_hi: alert.messageHi,
    by: "automatic (no operator approval)",
    simulated: true,
  };
  const [authority, drivers] = await Promise.all([
    send(setting("danger_confirmed_webhook"), { ...detail, audience: "highway_authority" }),
    send(setting("alert_approved_webhook"), { ...detail, audience: "drivers" }),
  ]);
  return { authority, drivers };
}

export const handler = async (event) => {
  if (!Array.isArray(event?.readings) || event.readings.length > 500) {
    return { error: "readings must be a list of at most 500" };
  }
  const found = detect(event.readings);
  let alert = null;
  let duplicate = false;
  let delivery = null;
  if (found) {
    const saved = await saveOnce(found);
    duplicate = saved.duplicate;
    alert = { ...found, alertId: saved.alertId };
    // send only for a new alert; a test in the console can pass "send": false
    if (!duplicate && event.send !== false) delivery = await notify(alert);
  }
  // one plain line for people watching the live log; the JSON line below stays for searching
  if (alert) {
    const km = alert.segmentId.replace("A1-E-", "");
    console.log(duplicate
      ? `REPEAT BLOCKED at km ${km} | same accident, already alerted`
      : `ACCIDENT DETECTED at km ${km} | ${alert.vehiclesStopped} vehicles stopped | saved as ${alert.alertId}`);
  }
  console.log(JSON.stringify({ readings: event.readings.length, alert: alert?.segmentId ?? null, duplicate,
    authority: delivery?.authority.status, drivers: delivery?.drivers.status }));
  return { alert, duplicate, delivery };
};
