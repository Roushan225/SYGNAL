import { PollyClient, SynthesizeSpeechCommand } from "@aws-sdk/client-polly";
import { NextResponse, type NextRequest } from "next/server";
import { getServerSession } from "@/lib/ahead/auth";
import { detectorCredentials } from "@/lib/ahead/detector-credentials";
import { canAccessControlRoom, getScopedDataForSession } from "@/lib/ahead/scope";

// the two fixed warnings; "metres" is spelled out so it is not read as the letter m
const LINES = {
  en: { code: "en-IN", text: "Accident 300 metres ahead. Traffic has stopped in fog. Slow down now." },
  hi: { code: "hi-IN", text: "300 मीटर आगे दुर्घटना। धुंध में ट्रैफिक रुका हुआ है। अभी गति धीमी करें।" },
} as const;

// the text never changes, so each line is generated once per server run
const cache = new Map<string, Uint8Array>();

/** The warning spoken by Amazon Polly, as MP3. `?incident=` reads a filed accident out to the control room instead. */
export async function GET(request: NextRequest) {
  const session = await getServerSession();
  if (!session || !canAccessControlRoom(session.role)) {
    return NextResponse.json({ error: "Control-room sign-in required." }, { status: session ? 403 : 401 });
  }
  let lang: "en" | "hi" = request.nextUrl.searchParams.get("lang") === "hi" ? "hi" : "en";
  let line: { code: "en-IN" | "hi-IN"; text: string } = LINES[lang];
  let key: string = lang;
  // the words come from the filed incident, never from the address
  const incidentId = request.nextUrl.searchParams.get("incident");
  if (incidentId) {
    const { alerts } = await getScopedDataForSession(session);
    const found = alerts.find((a) => a.id === incidentId);
    if (!found) return NextResponse.json({ error: "No such incident." }, { status: 404 });
    lang = "en";
    key = found.id;
    line = { code: "en-IN", text: `Control room. ${found.title.replace(/\bkm\b/g, "kilometre")}. ${found.summary}` };
  }
  let audio = cache.get(key);
  if (!audio) {
    try {
      const polly = new PollyClient({
        region: process.env.AHEAD_DETECTOR_REGION ?? "ap-south-1",
        credentials: detectorCredentials(),
      });
      const res = await polly.send(
        new SynthesizeSpeechCommand({
          Engine: "neural",
          VoiceId: "Kajal",
          LanguageCode: line.code,
          OutputFormat: "mp3",
          Text: line.text,
        }),
        { abortSignal: AbortSignal.timeout(8000) }
      );
      audio = await res.AudioStream!.transformToByteArray();
      cache.set(key, audio);
    } catch (err) {
      console.error("Polly unavailable:", err instanceof Error ? err.message : err);
      return NextResponse.json({ error: "Voice unavailable." }, { status: 503 });
    }
  }
  return new NextResponse(Buffer.from(audio), {
    headers: { "content-type": "audio/mpeg", "cache-control": "private, max-age=3600" },
  });
}
