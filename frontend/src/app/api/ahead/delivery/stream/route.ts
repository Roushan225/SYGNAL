import { subscribeDelivery, type DeliveryMessage } from "@/lib/ahead/delivery";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const raw = url.searchParams.get("channels")?.trim() || "admin:global";
  const channels = raw
    .split(",")
    .map((c) => c.trim())
    .filter(Boolean)
    .slice(0, 6);

  const encoder = new TextEncoder();
  let cleanup: (() => void) | null = null;

  const stream = new ReadableStream({
    start(controller) {
      const send = (msg: DeliveryMessage) => {
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(msg)}\n\n`));
        } catch {
          // Stream closed
        }
      };

      send({
        messageId: `conn-${Date.now()}`,
        type: "connected",
        simulationRunId: null,
        sessionId: null,
        isSimulated: false,
        occurredAt: new Date().toISOString(),
        payload: { channels, transport: "sse" },
      });

      const unsubs = channels.map((ch) => subscribeDelivery(ch, send));
      const heartbeat = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(`: keepalive\n\n`));
        } catch {
          clearInterval(heartbeat);
        }
      }, 15_000);

      cleanup = () => {
        clearInterval(heartbeat);
        for (const fn of unsubs) fn();
      };
    },
    cancel() {
      cleanup?.();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
