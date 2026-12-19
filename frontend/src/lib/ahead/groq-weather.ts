import fs from "node:fs/promises";
import path from "node:path";
import Groq from "groq-sdk";
import type { WeatherObservation } from "@/lib/ahead/types";
import { safeId, STORAGE_ROOT } from "@/lib/ahead/video-storage";

export interface GroqWeatherAnalysis {
  zoneId: string;
  observedAt: string | null;
  riskLevel: "LOW" | "MODERATE" | "HIGH" | "CRITICAL";
  confidence: "low" | "medium" | "high";
  executiveSummary: string;
  identifiedHazards: string[];
  drivingPrecautions: string[];
  recommendedOperatorActions: string[];
  driverAdvisoryMessages: string[];
  measuredVsInferredNote: string;
  modelUsed: string;
  generatedAt: string;
}

const WEATHER_DIR = path.join(STORAGE_ROOT, "weather");

export async function readCachedGroqWeather(
  zoneId: string
): Promise<GroqWeatherAnalysis | null> {
  try {
    const raw = await fs.readFile(
      path.join(WEATHER_DIR, `${safeId(zoneId)}-groq.json`),
      "utf8"
    );
    return JSON.parse(raw) as GroqWeatherAnalysis;
  } catch {
    return null;
  }
}

async function writeCachedGroqWeather(
  analysis: GroqWeatherAnalysis
): Promise<void> {
  await fs.mkdir(WEATHER_DIR, { recursive: true });
  await fs.writeFile(
    path.join(WEATHER_DIR, `${safeId(analysis.zoneId)}-groq.json`),
    JSON.stringify(analysis, null, 2),
    "utf8"
  );
}

export async function analyzeZoneWeatherWithGroq(
  weather: WeatherObservation,
  options?: { forceRefresh?: boolean }
): Promise<GroqWeatherAnalysis> {
  if (weather.status === "unconfigured" || weather.status === "unavailable") {
    throw new Error(
      weather.error ||
        "Cannot run Groq weather analysis because OpenWeather observations are unavailable."
    );
  }

  const cached = await readCachedGroqWeather(weather.zoneId);
  if (
    cached &&
    !options?.forceRefresh &&
    cached.observedAt === weather.observedAt
  ) {
    return cached;
  }

  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      "GROQ_API_KEY is not configured in frontend/.env.local."
    );
  }

  const model = process.env.GROQ_MODEL?.trim() || "openai/gpt-oss-120b";
  const groq = new Groq({ apiKey });

  const systemPrompt = `You are the AHEAD Highway Weather Safety Analyst.
Analyse the provided OpenWeather observation and short-term forecast for highway operations.

STRICT RULES:
1. Base your assessment ONLY on the provided OpenWeather measurements.
2. NEVER invent road conditions, traffic speeds, or weather values not present in the input.
3. NEVER treat high humidity or cloud cover as confirmed fog unless fog/mist or low visibility is actually reported.
4. Distinguish measured weather conditions from inferred driving/braking/wind hazards.
5. Answer: "Given the current weather conditions, what should highway authorities and motorists do to maintain road safety?"
6. Output ONLY valid JSON matching:
{
  "riskLevel": "LOW" | "MODERATE" | "HIGH" | "CRITICAL",
  "confidence": "low" | "medium" | "high",
  "executiveSummary": string,
  "identifiedHazards": string[],
  "drivingPrecautions": string[],
  "recommendedOperatorActions": string[],
  "driverAdvisoryMessages": string[],
  "measuredVsInferredNote": string
}`;

  const completion = await groq.chat.completions.create({
    model,
    temperature: 0.2,
    response_format: { type: "json_object" },
    messages: [
      { role: "system", content: systemPrompt },
      {
        role: "user",
        content: `Analyse this OpenWeather observation for highway zone ${weather.zoneId}:\n\n${JSON.stringify(
          weather,
          null,
          2
        )}`,
      },
    ],
  });

  const rawText = completion.choices?.[0]?.message?.content;
  if (!rawText) {
    throw new Error("Groq returned an empty weather analysis response.");
  }

  const parsed = JSON.parse(rawText) as Record<string, unknown>;
  const validLevels = new Set(["LOW", "MODERATE", "HIGH", "CRITICAL"]);
  const validConf = new Set(["low", "medium", "high"]);

  const asStrings = (val: unknown): string[] =>
    Array.isArray(val) ? val.filter((x): x is string => typeof x === "string" && x.trim().length > 0) : [];

  const result: GroqWeatherAnalysis = {
    zoneId: weather.zoneId,
    observedAt: weather.observedAt,
    riskLevel: validLevels.has(String(parsed.riskLevel).toUpperCase())
      ? (String(parsed.riskLevel).toUpperCase() as GroqWeatherAnalysis["riskLevel"])
      : "MODERATE",
    confidence: validConf.has(String(parsed.confidence))
      ? (parsed.confidence as GroqWeatherAnalysis["confidence"])
      : "medium",
    executiveSummary:
      typeof parsed.executiveSummary === "string"
        ? parsed.executiveSummary
        : "Weather safety summary unavailable.",
    identifiedHazards: asStrings(parsed.identifiedHazards),
    drivingPrecautions: asStrings(parsed.drivingPrecautions),
    recommendedOperatorActions: asStrings(parsed.recommendedOperatorActions),
    driverAdvisoryMessages: asStrings(parsed.driverAdvisoryMessages),
    measuredVsInferredNote:
      typeof parsed.measuredVsInferredNote === "string"
        ? parsed.measuredVsInferredNote
        : "Measured OpenWeather values are separated from inferred operational risks.",
    modelUsed: model,
    generatedAt: new Date().toISOString(),
  };

  await writeCachedGroqWeather(result);
  return result;
}
