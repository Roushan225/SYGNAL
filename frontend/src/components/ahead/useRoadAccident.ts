"use client";

import { useEffect, useMemo, useState } from "react";
import { placeOnDemoRoad, pointAtKm, roadBetween, safeStopBefore } from "@/lib/ahead/demo-road";
import type { DriverRouteWarning, HazardCandidateRecord } from "@/lib/ahead/types";

interface Accident {
  id: string;
  km: number;
  summary: string;
  reportedAt: string;
  status: string;
}

const APPROACH_KM = 4;
const DRIVE_MS = 20_000;

/** Follows a simulated car that is driving towards the newest accident and pulls over before it. */
export function useRoadAccident(enabled: boolean) {
  const [accident, setAccident] = useState<Accident | null>(null);
  const [progress, setProgress] = useState(0);
  const [acknowledged, setAcknowledged] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const check = async () => {
      const res = await fetch("/api/ahead/driver/accident", { cache: "no-store" }).catch(() => null);
      if (!res?.ok) return;
      const found = ((await res.json()) as { accident: Accident | null }).accident;
      setAccident((now) => (now?.id === found?.id && now?.status === found?.status ? now : found));
    };
    void check();
    const timer = setInterval(check, 2000);
    return () => clearInterval(timer);
  }, [enabled]);

  const id = accident?.id;
  useEffect(() => {
    if (!id) return;
    const start = Date.now();
    const timer = setInterval(() => {
      const p = Math.min((Date.now() - start) / DRIVE_MS, 1);
      setProgress(p);
      if (p === 1) clearInterval(timer);
    }, 200);
    return () => {
      clearInterval(timer);
      setProgress(0);
    };
  }, [id]);

  const route = useMemo(() => {
    const label = accident && `NH-XX km ${accident.km} Southbound`;
    const place = label && placeOnDemoRoad(label);
    if (!accident || !label || !place) return null;
    const stop = safeStopBefore(accident.km);
    const stopKm = stop?.km ?? Math.max(10, accident.km - 1);
    const startKm = Math.max(10, stopKm - APPROACH_KM);
    const path = roadBetween(startKm, accident.km);
    const [from, to] = [path[0], path[path.length - 1]];
    const headingDeg = (Math.atan2((to.lng - from.lng) * Math.cos((from.lat * Math.PI) / 180), to.lat - from.lat) * 180) / Math.PI;
    const hazard: HazardCandidateRecord = {
      hazardId: accident.id,
      correlationKey: accident.id,
      hazardCategory: "confirmed_incident",
      severity: "high",
      status: "published",
      title: `Accident at ${label}`,
      summary: accident.summary,
      recommendedAction: "Slow down now.",
      zoneId: place.zoneId,
      segmentId: place.segmentId,
      segmentName: label,
      direction: "Southbound",
      lat: place.lat,
      lng: place.lng,
      cameraIds: [],
      observationIds: [],
      observationCount: 1,
      confidence: 0.85,
      freshness: "fresh",
      evidenceRef: null,
      sourceType: "simulated",
      simulationRunId: null,
      isSimulated: true,
      firstObservedAt: accident.reportedAt,
      lastObservedAt: accident.reportedAt,
      updatedAt: accident.reportedAt,
      expiresAt: accident.reportedAt,
    };
    return { accident, label, stop, stopKm, startKm, path, headingDeg, hazard };
  }, [accident]);

  return useMemo(() => {
    if (!enabled || !route) return null;
    const { hazard, stop, label } = route;
    // eases off as it nears the stop
    const km = route.startKm + (route.stopKm - route.startKm) * (1 - (1 - progress) ** 2);
    const distanceM = Math.round((route.accident.km - km) * 1000);
    const toStopM = Math.round((route.stopKm - km) * 1000);
    const warning: DriverRouteWarning = {
      warningId: hazard.hazardId,
      hazardId: hazard.hazardId,
      sessionId: "",
      highwayCode: "NH-XX",
      hazardCategory: hazard.hazardCategory,
      severity: "high",
      headline: hazard.title,
      message: `Traffic has stopped in fog at ${label}.`,
      recommendedAction: stop ? `Slow down. Pull over at ${stop.name}.` : "Slow down now and stop before the queue.",
      segmentId: hazard.segmentId,
      segmentName: label,
      direction: hazard.direction,
      lat: hazard.lat,
      lng: hazard.lng,
      routeRelevance: "ahead_on_route",
      distanceAheadMeters: distanceM,
      etaSeconds: null,
      confidence: hazard.confidence,
      freshness: "fresh",
      sourceType: "simulated",
      evidenceRef: null,
      status: "published",
      approvalMode: "simulation_auto_dispatch",
      deliveryStatus: "sent",
      deliveryAttempts: 1,
      deliveryError: null,
      observedAt: route.accident.reportedAt,
      createdAt: route.accident.reportedAt,
      deliveredAt: null,
      acknowledgedAt: acknowledged === hazard.hazardId ? route.accident.reportedAt : null,
      expiresAt: route.accident.reportedAt,
      simulationRunId: null,
      isSimulated: true,
      relevanceExplanation: "Same road and direction, ahead of the car.",
    };
    return {
      hazard,
      warning,
      path: route.path,
      stops: stop ? [{ ...stop, distanceMeters: toStopM }] : [],
      vehicle: pointAtKm(km),
      headingDeg: route.headingDeg,
      distanceM,
      stopped: progress === 1,
      stoppedAt: stop ? `Waiting at ${stop.name}` : "Waiting behind the accident",
      patrol: route.accident.status === "patrol_sent",
      cleared: route.accident.status === "cleared",
      acknowledge: () => setAcknowledged(hazard.hazardId),
    };
  }, [enabled, route, progress, acknowledged]);
}
