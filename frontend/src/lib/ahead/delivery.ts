import crypto from "node:crypto";

/**
 * Deployment-compatible live notification delivery adapter.
 * Uses Server-Sent Events (SSE) on standard Next.js server deployments with
 * graceful bounded-polling fallback when persistent streams are interrupted.
 * Does NOT require a separate WebSocket daemon or long-running Lambda.
 */

export type DeliveryEventType =
  | "connected"
  | "run_updated"
  | "position_updated"
  | "observation_processed"
  | "hazard_updated"
  | "warning_published"
  | "warning_resolved"
  | "trace_added";

export interface DeliveryMessage {
  messageId: string;
  type: DeliveryEventType;
  simulationRunId: string | null;
  sessionId: string | null;
  isSimulated: boolean;
  occurredAt: string;
  payload: unknown;
}

type Subscriber = (msg: DeliveryMessage) => void;

interface DeliveryHub {
  channels: Map<string, Set<Subscriber>>;
}

declare global {
  var __aheadDeliveryHub: DeliveryHub | undefined;
}

function getHub(): DeliveryHub {
  if (!globalThis.__aheadDeliveryHub) {
    globalThis.__aheadDeliveryHub = { channels: new Map() };
  }
  return globalThis.__aheadDeliveryHub;
}

export function subscribeDelivery(channel: string, cb: Subscriber): () => void {
  const hub = getHub();
  let set = hub.channels.get(channel);
  if (!set) {
    set = new Set();
    hub.channels.set(channel, set);
  }
  set.add(cb);
  return () => {
    const existing = hub.channels.get(channel);
    if (existing) {
      existing.delete(cb);
      if (existing.size === 0) hub.channels.delete(channel);
    }
  };
}

export function publishDelivery(
  channels: string[],
  input: Omit<DeliveryMessage, "messageId" | "occurredAt">
): { message: DeliveryMessage; subscriberCount: number } {
  const message: DeliveryMessage = {
    ...input,
    messageId: `msg-${crypto.randomUUID().slice(0, 10)}`,
    occurredAt: new Date().toISOString(),
  };

  const hub = getHub();
  const notified = new Set<Subscriber>();
  for (const ch of channels) {
    const set = hub.channels.get(ch);
    if (!set) continue;
    for (const fn of set) {
      if (notified.has(fn)) continue;
      notified.add(fn);
      try {
        fn(message);
      } catch {
        // Isolate subscriber error so one dropped client never breaks delivery
      }
    }
  }
  return { message, subscriberCount: notified.size };
}

export function getDeliveryStats(): {
  transport: "sse" | "polling";
  activeChannels: number;
  activeSubscribers: number;
} {
  const hub = getHub();
  let activeSubscribers = 0;
  for (const set of hub.channels.values()) {
    activeSubscribers += set.size;
  }
  return {
    transport: "sse",
    activeChannels: hub.channels.size,
    activeSubscribers,
  };
}
