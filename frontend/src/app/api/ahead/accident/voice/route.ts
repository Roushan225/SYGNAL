import { PollyClient, SynthesizeSpeechCommand } from "@aws-sdk/client-polly";
import { fromIni } from "@aws-sdk/credential-providers";
import { NextResponse, type NextRequest } from "next/server";
import { getServerSession } from "@/lib/ahead/auth";
import { canAccessControlRoom } from "@/lib/ahead/scope";

// the two fixed warnings; "metres" is spelled out so it is not read as the letter m
const LINES = {
  en: { code: "en-IN", text: "Accident 300 metres ahead. Traffic has stopped in fog. Slow down now." },
  hi: { code: "hi-IN", text: "300 मीटर आगे दुर्घटना। धुंध में ट्रैफिक रुका हुआ है। अभी गति धीमी करें।" },
} as const;

// the text never changes, so each line is generated once per server run
const cache = new Map<string, Uint8Array>();

/** The warning spoken by Amazon Polly, as MP3. */
export async function GET(request: NextRequest) {
  const session = await getServerSession();
  if (!session || !canAccessControlRoom(session.role)) {
    return NextResponse.json({ error: "Control-room sign-in required." }, { status: session ? 403 : 401 });
  }
  const lang = request.nextUrl.searchParams.get("lang") === "hi" ? "hi" : "en";
  let audio = cache.get(lang);
  if (!audio) {
    try {
      const polly = new PollyClient({
        region: process.env.AHEAD_DETECTOR_REGION ?? "ap-south-1",
        credentials: fromIni({ profile: process.env.AHEAD_DETECTOR_PROFILE ?? "sygnal" }),
      });
      const res = await polly.send(
        new SynthesizeSpeechCommand({
          Engine: "neural",
          VoiceId: "Kajal",
          LanguageCode: LINES[lang].code,
          OutputFormat: "mp3",
          Text: LINES[lang].text,
        }),
        { abortSignal: AbortSignal.timeout(8000) }
      );
      audio = await res.AudioStream!.transformToByteArray();
      cache.set(lang, audio);
    } catch (err) {
      console.error("Polly unavailable:", err instanceof Error ? err.message : err);
      return NextResponse.json({ error: "Voice unavailable." }, { status: 503 });
    }
  }
  return new NextResponse(Buffer.from(audio), {
    headers: { "content-type": "audio/mpeg", "cache-control": "private, max-age=3600" },
  });
}
