import crypto from "node:crypto";
import Groq from "groq-sdk";
import { getAllCameras, getAllSegments } from "@/lib/ahead/repository";
import type {
  CorridorCameraInput,
  CorridorSession,
  GroqCorridorAssessment,
  GroqRecommendationItem,
  VideoAnalysisJob,
  WeatherObservation,
} from "@/lib/ahead/types";

interface EvidenceCameraPayload {
  orderIndex: number;
  roleInCorridor: "upstream" | "midstream" | "downstream";
  cameraId: string;
  cameraName: string;
  segmentName: string;
  recordingTimestamp: string;
  sourceMode: string;
  jobStatus: string;
  speedMetrics: NonNullable<VideoAnalysisJob["results"]>["speedMetrics"];
  densityAndClustering: NonNullable<VideoAnalysisJob["results"]>["densityAndClustering"];
  temporalAnalysis: NonNullable<VideoAnalysisJob["results"]>["temporalAnalysis"];
  visibilityAssessment: string;
  qualityWarnings: string[];
  detectionsByClass: Record<string, number>;
  approximateUniqueTracksByClass: Record<string, number>;
}

function normalizeRecommendations(
  rawList: unknown,
  defaultPriority: GroqRecommendationItem["priority"]
): GroqRecommendationItem[] {
  if (!Array.isArray(rawList)) return [];
  return rawList
    .map((item): GroqRecommendationItem | null => {
      if (!item || typeof item !== "object") return null;
      const obj = item as Record<string, unknown>;
      const action = typeof obj.action === "string" ? obj.action.trim() : "";
      if (!action) return null;
      const rawPrio =
        typeof obj.priority === "string" ? obj.priority.toLowerCase() : "";
      const priority: GroqRecommendationItem["priority"] =
        rawPrio === "urgent"
          ? "critical"
          : ["low", "medium", "high", "critical", "immediate", "preventive", "responder"].includes(
              rawPrio
            )
          ? (rawPrio as GroqRecommendationItem["priority"])
          : defaultPriority;

      return {
        id: `rec-${crypto.randomUUID().slice(0, 8)}`,
        priority,
        action,
        targetAudience:
          typeof obj.responsible_authority === "string"
            ? obj.responsible_authority
            : typeof obj.targetAudience === "string"
            ? obj.targetAudience
            : "Highway Operations",
        affectedLocation:
          typeof obj.location === "string"
            ? obj.location
            : typeof obj.affectedLocation === "string"
            ? obj.affectedLocation
            : undefined,
        reason: typeof obj.reason === "string" ? obj.reason : undefined,
        timeframe:
          typeof obj.timeframe === "string" ? obj.timeframe : undefined,
        supportingEvidence:
          typeof obj.reason === "string"
            ? obj.reason
            : typeof obj.supportingEvidence === "string"
            ? obj.supportingEvidence
            : "Derived from multi-camera and weather evidence.",
        decision: "pending",
      };
    })
    .filter((x): x is GroqRecommendationItem => x !== null);
}

export async function runGroqCorridorReasoning(params: {
  session: CorridorSession;
  weather: WeatherObservation | null;
  orderedJobs: Array<{ slot: CorridorCameraInput; job: VideoAnalysisJob }>;
  comparisons: string[];
}): Promise<GroqCorridorAssessment> {
  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      "GROQ_API_KEY is not configured in frontend/.env.local. Reasoning engine cannot run without a valid key."
    );
  }

  const model = process.env.GROQ_MODEL?.trim() || "openai/gpt-oss-120b";
  const groq = new Groq({ apiKey });

  const [allCameras, allSegments] = await Promise.all([
    getAllCameras(),
    getAllSegments(),
  ]);

  const cameraEvidence: EvidenceCameraPayload[] = params.orderedJobs.map(
    ({ slot, job }, idx) => {
      const cam = allCameras.find((c) => c.id === slot.cameraId);
      const seg = allSegments.find((s) => s.id === slot.segmentId);
      const res = job.results!;
      return {
        orderIndex: idx,
        roleInCorridor:
          idx === 0
            ? "upstream"
            : idx === params.orderedJobs.length - 1
            ? "downstream"
            : "midstream",
        cameraId: slot.cameraId,
        cameraName: cam?.name ?? slot.cameraId,
        segmentName: seg?.name ?? slot.segmentId,
        recordingTimestamp: slot.recordingTimestamp,
        sourceMode: slot.sourceMode,
        jobStatus: job.status,
        speedMetrics: res.speedMetrics,
        densityAndClustering: res.densityAndClustering,
        temporalAnalysis: res.temporalAnalysis,
        visibilityAssessment: res.visibilityAssessment,
        qualityWarnings: res.qualityWarnings,
        detectionsByClass: res.detectionsByClass,
        approximateUniqueTracksByClass: res.approximateUniqueTracksByClass,
      };
    }
  );

  const evidencePackage = {
    corridor: {
      sessionId: params.session.sessionId,
      highway: params.session.highwayId,
      direction: params.session.direction,
      zoneId: params.session.zoneId,
    },
    zoneWeather: params.weather,
    camerasUpstreamToDownstream: cameraEvidence,
    upstreamToDownstreamComparisons: params.comparisons,
  };

  const systemPrompt = `You are a Senior Highway Safety Intelligence Analyst working with a National Highway Traffic Management Authority.
Your audience consists of highway administrators, traffic control room operators, highway patrol supervisors, road safety authorities, and emergency response coordinators.

WRITING STYLE:
- Write like an experienced highway operations analyst, NOT like an AI chatbot or raw computer vision system.
- Use professional, authoritative, and concise language. Explain technical findings in terms an administrator can act on.
- Avoid dumping raw JSON, variable names, Boolean values, or internal field names.
- Interpret what the data means rather than repeating raw numbers.
- Never invent incidents, traffic conditions, road obstructions, or weather hazards.
- Never treat high humidity or cloud cover as confirmed fog unless fog/mist or low visibility is actually reported.
- Never present uncalibrated pixel displacement as km/h speed.
- Never treat missing or degraded footage as zero traffic.
- Never confuse a potential hazard with a confirmed accident or emergency; do not recommend emergency deployment without sufficient evidence.

OUTPUT FORMAT (valid JSON only, no Markdown fences):
{
  "executive_summary": "A concise, powerful administrative assessment of the entire corridor.",
  "overall_risk": "LOW | MODERATE | HIGH | CRITICAL",
  "confidence": "LOW | MEDIUM | HIGH",
  "key_observations": [
    {
      "title": "Short observation heading",
      "finding": "What was observed.",
      "operational_significance": "Why it matters to highway authorities.",
      "location": "Relevant camera, kilometre marker or segment",
      "severity": "LOW | MODERATE | HIGH"
    }
  ],
  "weather_assessment": {
    "condition": "Assessment of weather conditions",
    "road_safety_impact": "Implications for driving and road safety",
    "weather_risk": "LOW | MODERATE | HIGH"
  },
  "traffic_assessment": {
    "traffic_pattern": "Overall traffic behaviour",
    "congestion_status": "Assessment of congestion or queue formation",
    "critical_locations": ["Affected locations"],
    "trend": "IMPROVING | STABLE | DETERIORATING | UNCERTAIN"
  },
  "cross_camera_analysis": "Explain upstream, midstream and downstream relationships.",
  "potential_hazards": [
    {
      "hazard": "Potential hazard",
      "evidence": "Supporting observations",
      "likelihood": "LOW | MEDIUM | HIGH",
      "recommended_attention": "Required monitoring or intervention"
    }
  ],
  "operational_recommendations": [
    {
      "action": "Specific administrative action",
      "reason": "Why it is necessary",
      "location": "Where it should be implemented",
      "responsible_authority": "Relevant department",
      "priority": "LOW | MEDIUM | HIGH | URGENT",
      "timeframe": "Suggested implementation timeframe"
    }
  ],
  "data_quality_notes": [
    "Mention camera failures, motion blur, missing calibration or insufficient observations."
  ],
  "monitoring_priority": "What authorities should monitor next."
}`;

  const completion = await groq.chat.completions.create({
    model,
    temperature: 0.2,
    response_format: { type: "json_object" },
    messages: [
      { role: "system", content: systemPrompt },
      {
        role: "user",
        content: `Analyse this multi-camera highway corridor and weather evidence package and return the structured JSON intelligence report:\n\n${JSON.stringify(
          evidencePackage,
          null,
          2
        )}`,
      },
    ],
  });

  const rawText = completion.choices?.[0]?.message?.content;
  if (!rawText) {
    throw new Error("Groq returned an empty response.");
  }

  const parsed = JSON.parse(rawText) as Record<string, unknown>;

  const rawRisk = String(parsed.overall_risk ?? "uncertain").toLowerCase();
  const validSeverities = new Set(["low", "moderate", "high", "critical", "uncertain"]);
  const riskSeverity = validSeverities.has(rawRisk)
    ? (rawRisk as GroqCorridorAssessment["riskSeverity"])
    : "uncertain";

  const rawConf = String(parsed.confidence ?? "low").toLowerCase();
  const validConfidences = new Set(["low", "medium", "high"]);
  const confidence = validConfidences.has(rawConf)
    ? (rawConf as GroqCorridorAssessment["confidence"])
    : "low";

  const weatherObj =
    parsed.weather_assessment && typeof parsed.weather_assessment === "object"
      ? (parsed.weather_assessment as Record<string, unknown>)
      : {};
  const trafficObj =
    parsed.traffic_assessment && typeof parsed.traffic_assessment === "object"
      ? (parsed.traffic_assessment as Record<string, unknown>)
      : {};

  const keyObservations: NonNullable<GroqCorridorAssessment["keyObservations"]> = Array.isArray(
    parsed.key_observations
  )
    ? parsed.key_observations
        .filter((o): o is Record<string, unknown> => Boolean(o) && typeof o === "object")
        .map((o) => {
          const sev = String(o.severity ?? "LOW").toUpperCase();
          return {
            title: typeof o.title === "string" ? o.title : "Observation",
            finding: typeof o.finding === "string" ? o.finding : "",
            operationalSignificance:
              typeof o.operational_significance === "string"
                ? o.operational_significance
                : "",
            location: typeof o.location === "string" ? o.location : "Corridor",
            severity:
              sev === "HIGH" || sev === "MODERATE" ? sev : "LOW",
          };
        })
    : [];

  const hazards: GroqCorridorAssessment["potentialDevelopingHazards"] = Array.isArray(
    parsed.potential_hazards
  )
    ? parsed.potential_hazards
        .filter((h): h is Record<string, unknown> => Boolean(h) && typeof h === "object")
        .map((h) => {
          const lik = String(h.likelihood ?? "medium").toLowerCase();
          return {
            hazard: typeof h.hazard === "string" ? h.hazard : "Potential hazard",
            category: "possible_risk" as const,
            supportingEvidence:
              typeof h.evidence === "string"
                ? h.evidence
                : "See corridor observations.",
            confidence: validConfidences.has(lik)
              ? (lik as "low" | "medium" | "high")
              : "medium",
          };
        })
    : [];

  const recs = normalizeRecommendations(
    parsed.operational_recommendations,
    "immediate"
  );

  const dataQualityNotes = Array.isArray(parsed.data_quality_notes)
    ? parsed.data_quality_notes.filter((n): n is string => typeof n === "string")
    : [];

  const wRisk = String(weatherObj.weather_risk ?? "LOW").toUpperCase();
  const tTrend = String(trafficObj.trend ?? "UNCERTAIN").toUpperCase();

  return {
    executiveAssessment:
      typeof parsed.executive_summary === "string"
        ? parsed.executive_summary
        : "Assessment generated with incomplete executive summary.",
    crossCameraAnalysis:
      typeof parsed.cross_camera_analysis === "string"
        ? parsed.cross_camera_analysis
        : "Cross-camera analysis unavailable.",
    crossCameraCorrelation:
      typeof parsed.cross_camera_analysis === "string"
        ? parsed.cross_camera_analysis
        : "Cross-camera analysis unavailable.",
    weatherRiskAssessment: [
      typeof weatherObj.condition === "string" ? weatherObj.condition : "",
      typeof weatherObj.road_safety_impact === "string"
        ? weatherObj.road_safety_impact
        : "",
    ]
      .filter(Boolean)
      .join(" "),
    trafficBehaviourAnalysis: [
      typeof trafficObj.traffic_pattern === "string"
        ? trafficObj.traffic_pattern
        : "",
      typeof trafficObj.congestion_status === "string"
        ? trafficObj.congestion_status
        : "",
    ]
      .filter(Boolean)
      .join(" "),
    potentialDevelopingHazards: hazards,
    riskSeverity,
    confidence,
    affectedSegment: Array.isArray(trafficObj.critical_locations)
      ? trafficObj.critical_locations.filter((x): x is string => typeof x === "string").join(", ")
      : undefined,
    recommendedImmediateMeasures: recs,
    recommendedPreventiveMeasures: [],
    suggestedAuthorityActions: [],
    evidenceLinks: keyObservations.map((k) => ({
      conclusion: `${k.title} (${k.location})`,
      evidence: `${k.finding} — ${k.operationalSignificance}`,
    })),
    limitations: dataQualityNotes,
    keyObservations,
    weatherAssessmentDetail: {
      condition:
        typeof weatherObj.condition === "string" ? weatherObj.condition : "—",
      roadSafetyImpact:
        typeof weatherObj.road_safety_impact === "string"
          ? weatherObj.road_safety_impact
          : "—",
      weatherRisk:
        wRisk === "HIGH" || wRisk === "MODERATE" ? wRisk : "LOW",
    },
    trafficAssessmentDetail: {
      trafficPattern:
        typeof trafficObj.traffic_pattern === "string"
          ? trafficObj.traffic_pattern
          : "—",
      congestionStatus:
        typeof trafficObj.congestion_status === "string"
          ? trafficObj.congestion_status
          : "—",
      criticalLocations: Array.isArray(trafficObj.critical_locations)
        ? trafficObj.critical_locations.filter((x): x is string => typeof x === "string")
        : [],
      trend:
        tTrend === "IMPROVING" ||
        tTrend === "STABLE" ||
        tTrend === "DETERIORATING"
          ? tTrend
          : "UNCERTAIN",
    },
    dataQualityNotes,
    monitoringPriority:
      typeof parsed.monitoring_priority === "string"
        ? parsed.monitoring_priority
        : undefined,
    modelUsed: model,
    generatedAt: new Date().toISOString(),
  };
}
