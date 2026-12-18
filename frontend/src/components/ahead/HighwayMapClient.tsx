"use client";

import Link from "next/link";
import { useState } from "react";
import HighwayMap from "@/components/ahead/HighwayMap";
import {
  getFreshnessBadgeClasses,
  getFreshnessFromStatus,
} from "@/lib/ahead/format";
import type {
  Camera,
  OperationalAlert,
  RoadSegment,
  Zone,
} from "@/lib/ahead/types";

interface HighwayMapClientProps {
  zones: Zone[];
  segments: RoadSegment[];
  cameras: Camera[];
  alerts: OperationalAlert[];
  initialZoneId?: string;
}

export default function HighwayMapClient({
  zones,
  segments,
  cameras,
  alerts,
  initialZoneId,
}: HighwayMapClientProps) {
  const [selectedZoneId, setSelectedZoneId] = useState<string>(
    initialZoneId && zones.some((z) => z.id === initialZoneId)
      ? initialZoneId
      : zones[0]?.id ?? "zone-a"
  );

  const selectedZone = zones.find((z) => z.id === selectedZoneId) ?? zones[0];
  const zoneSegments = segments.filter((s) => s.zoneId === selectedZoneId);
  const zoneCameras = cameras.filter((c) => c.zoneId === selectedZoneId);
  const zoneAlerts = alerts.filter((a) => a.zoneId === selectedZoneId);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#0b1d33]">
            Highway Operations Map
          </h1>
          <p className="mt-1 text-xs text-slate-600">
            Select a highway zone to inspect its road segments, cameras, weather, and incidents.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {zones.map((z) => (
            <button
              key={z.id}
              type="button"
              onClick={() => setSelectedZoneId(z.id)}
              className={`rounded-md border px-3 py-1.5 text-xs font-medium transition ${
                z.id === selectedZoneId
                  ? "border-[#2457d6] bg-[#2457d6] text-white"
                  : "border-slate-300 bg-white text-[#0b1d33] hover:bg-slate-50"
              }`}
            >
              {z.name.split(" — ")[0]}
            </button>
          ))}
        </div>
      </header>

      <HighwayMap
        zones={zones}
        segments={segments}
        cameras={cameras}
        alerts={alerts}
        selectedZoneId={selectedZoneId}
        onSelectZone={setSelectedZoneId}
      />

      {selectedZone && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <p className="text-xs font-mono text-slate-500">
                {selectedZone.corridorRange} · Centroid {selectedZone.center[0]},{" "}
                {selectedZone.center[1]}
              </p>
              <h2 className="mt-0.5 text-lg font-semibold text-[#0b1d33]">
                {selectedZone.name}
              </h2>
              <p className="mt-0.5 text-xs text-slate-600">{selectedZone.description}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link
                href={`/dashboard/weather?zoneId=${selectedZone.id}`}
                className="rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-[#0b1d33] hover:bg-slate-50"
              >
                Zone Weather →
              </Link>
              <Link
                href={`/dashboard/corridor?zoneId=${selectedZone.id}`}
                className="rounded-md bg-[#2457d6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1b44ab]"
              >
                Open Corridor Monitoring →
              </Link>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            <div className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Road Segments ({zoneSegments.length})
              </h3>
              {zoneSegments.map((seg) => (
                <div
                  key={seg.id}
                  className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs"
                >
                  <p className="font-semibold text-[#0b1d33]">{seg.name}</p>
                  <p className="text-slate-500">
                    Upstream: {seg.upstreamSegmentIds.join(", ") || "Entry"} → Downstream:{" "}
                    {seg.downstreamSegmentIds.join(", ") || "Exit"}
                  </p>
                </div>
              ))}
            </div>

            <div className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Cameras ({zoneCameras.length})
              </h3>
              {zoneCameras.map((cam) => {
                const freshness = getFreshnessFromStatus(cam.connectionStatus);
                return (
                  <Link
                    key={cam.id}
                    href={`/dashboard/cameras/${cam.id}`}
                    className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs hover:border-[#2457d6]"
                  >
                    <div>
                      <p className="font-semibold text-[#0b1d33]">{cam.name}</p>
                      <p className="text-slate-500">{cam.locationLabel}</p>
                    </div>
                    <span
                      className={`rounded border px-2 py-0.5 text-[11px] font-medium ${getFreshnessBadgeClasses(
                        freshness
                      )}`}
                    >
                      {freshness}
                    </span>
                  </Link>
                );
              })}
            </div>

            <div className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Zone Incidents ({zoneAlerts.length})
              </h3>
              {zoneAlerts.length === 0 ? (
                <p className="text-xs text-slate-500">No baseline incidents in this zone.</p>
              ) : (
                zoneAlerts.map((a) => (
                  <div
                    key={a.id}
                    className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs space-y-1"
                  >
                    <span className="font-semibold uppercase text-red-700">
                      {a.severity} · Demo Baseline
                    </span>
                    <p className="font-medium text-[#0b1d33]">{a.title}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
