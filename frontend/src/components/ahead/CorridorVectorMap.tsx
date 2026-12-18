"use client";

import { useMemo, useState } from "react";
import type {
  Camera,
  DriverRouteWarning,
  GeoCoord,
  HazardCandidateRecord,
  RoadSegment,
  Zone,
} from "@/lib/ahead/types";

interface CorridorVectorMapProps {
  zones: Zone[];
  segments: RoadSegment[];
  cameras: Camera[];
  hazards: HazardCandidateRecord[];
  warnings?: DriverRouteWarning[];
  routePath?: GeoCoord[];
  vehiclePosition?: GeoCoord | null;
  vehicleHeadingDeg?: number;
  destination?: GeoCoord | null;
  destinationLabel?: string;
  isSimulated?: boolean;
  darkTheme?: boolean;
  compact?: boolean;
  onSelectHazard?: (hazard: HazardCandidateRecord) => void;
}

const VIEW_W = 860;
const VIEW_H = 540;
const PAD = 56;

export default function CorridorVectorMap({
  zones,
  segments,
  cameras,
  hazards,
  routePath = [],
  vehiclePosition = null,
  vehicleHeadingDeg = 145,
  destination = null,
  destinationLabel,
  isSimulated = true,
  darkTheme = false,
  compact = false,
  onSelectHazard,
}: CorridorVectorMapProps) {
  const [zoom, setZoom] = useState(1);
  const [showOpposite, setShowOpposite] = useState(true);
  const [hoveredLabel, setHoveredLabel] = useState<string | null>(null);

  const bounds = useMemo(() => {
    const lats: number[] = [];
    const lngs: number[] = [];
    for (const s of segments) {
      for (const [la, ln] of s.coordinates) {
        lats.push(la);
        lngs.push(ln);
      }
    }
    for (const c of cameras) {
      lats.push(c.lat);
      lngs.push(c.lng);
    }
    if (lats.length === 0) {
      return { minLat: 27.72, maxLat: 28.01, minLng: 77.53, maxLng: 77.76 };
    }
    const padLat = 0.02;
    const padLng = 0.022;
    return {
      minLat: Math.min(...lats) - padLat,
      maxLat: Math.max(...lats) + padLat,
      minLng: Math.min(...lngs) - padLng,
      maxLng: Math.max(...lngs) + padLng,
    };
  }, [segments, cameras]);

  const project = useMemo(() => {
    const latSpan = Math.max(0.01, bounds.maxLat - bounds.minLat);
    const lngSpan = Math.max(0.01, bounds.maxLng - bounds.minLng);
    const usableW = VIEW_W - PAD * 2;
    const usableH = VIEW_H - PAD * 2;
    const scale = Math.min(usableW / lngSpan, usableH / latSpan);
    const offsetX = (VIEW_W - lngSpan * scale) / 2;
    const offsetY = (VIEW_H - latSpan * scale) / 2;
    return (lat: number, lng: number) => ({
      x: offsetX + (lng - bounds.minLng) * scale,
      y: offsetY + (bounds.maxLat - lat) * scale,
    });
  }, [bounds]);

  const visibleSegments = useMemo(
    () =>
      showOpposite
        ? segments
        : segments.filter((s) => s.direction.toLowerCase() !== "northbound"),
    [segments, showOpposite]
  );

  const routePointsStr = useMemo(() => {
    if (routePath.length < 2) return "";
    return routePath
      .map((p) => {
        const pt = project(p.lat, p.lng);
        return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
      })
      .join(" ");
  }, [routePath, project]);

  const vehiclePt = vehiclePosition
    ? project(vehiclePosition.lat, vehiclePosition.lng)
    : null;
  const destPt = destination ? project(destination.lat, destination.lng) : null;

  const activeHazards = hazards.filter(
    (h) => h.status !== "resolved" && h.status !== "expired" && h.status !== "dismissed"
  );

  const mapplsKeySet = Boolean(process.env.NEXT_PUBLIC_MAPPLS_API_KEY?.trim());
  const bgClass = darkTheme ? "bg-[#071324] border-slate-800 text-slate-100" : "bg-white border-slate-200 text-[#0b1d33]";
  const svgBg = darkTheme ? "#09182e" : "#f1f5f9";
  const gridStroke = darkTheme ? "#162a47" : "#e2e8f0";

  return (
    <div className={`rounded-xl border overflow-hidden flex flex-col ${bgClass}`}>
      <div
        className={`flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b text-xs ${
          darkTheme ? "border-slate-800 bg-[#0b1d33]" : "border-slate-200 bg-slate-50"
        }`}
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold">NH-XX Corridor Map (WGS84)</span>
          <span
            className={`rounded px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
              isSimulated
                ? "bg-amber-500/20 text-amber-600 border border-amber-500/40"
                : "bg-emerald-500/20 text-emerald-700 border border-emerald-500/40"
            }`}
          >
            {isSimulated ? "SIMULATION" : "LIVE VIEW"}
          </span>
          <span className={`text-[10px] ${darkTheme ? "text-slate-400" : "text-slate-500"}`}>
            {mapplsKeySet
              ? "Mappls SDK key configured"
              : "Offline-safe vector corridor view (Mappls key optional)"}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowOpposite((v) => !v)}
            className={`rounded border px-2 py-1 text-[11px] font-medium transition ${
              showOpposite
                ? "border-[#2457d6] bg-[#2457d6]/10 text-[#2457d6]"
                : darkTheme
                ? "border-slate-700 text-slate-300"
                : "border-slate-300 text-slate-600"
            }`}
          >
            {showOpposite ? "Opposite Lane: ON" : "Opposite Lane: OFF"}
          </button>
          <button
            type="button"
            aria-label="Zoom out"
            onClick={() => setZoom((z) => Math.max(0.85, Number((z - 0.15).toFixed(2))))}
            className={`rounded border px-2 py-1 text-[11px] font-semibold ${
              darkTheme
                ? "border-slate-700 text-slate-200 hover:bg-slate-800"
                : "border-slate-300 text-slate-700 hover:bg-white"
            }`}
          >
            −
          </button>
          <button
            type="button"
            aria-label="Reset zoom"
            onClick={() => setZoom(1)}
            className={`rounded border px-2 py-1 text-[11px] font-medium ${
              darkTheme
                ? "border-slate-700 text-slate-200 hover:bg-slate-800"
                : "border-slate-300 text-slate-700 hover:bg-white"
            }`}
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            type="button"
            aria-label="Zoom in"
            onClick={() => setZoom((z) => Math.min(2, Number((z + 0.15).toFixed(2))))}
            className={`rounded border px-2 py-1 text-[11px] font-semibold ${
              darkTheme
                ? "border-slate-700 text-slate-200 hover:bg-slate-800"
                : "border-slate-300 text-slate-700 hover:bg-white"
            }`}
          >
            +
          </button>
        </div>
      </div>

      <div className={`relative w-full overflow-hidden ${compact ? "h-[380px]" : "h-[460px]"}`}>
        <svg
          viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
          className="h-full w-full select-none"
          style={{ background: svgBg }}
          role="img"
          aria-label="Interactive NH-XX highway corridor map showing road segments, cameras, route, vehicle position, and hazards"
        >
          <defs>
            <pattern id="aheadGrid" width="48" height="48" patternUnits="userSpaceOnUse">
              <path
                d="M 48 0 L 0 0 0 48"
                fill="none"
                stroke={gridStroke}
                strokeWidth="1"
              />
            </pattern>
            <filter id="glowBlue" x="-30%" y="-30%" width="160%" height="160%">
              <feGaussianBlur stdDeviation="3" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          <rect width={VIEW_W} height={VIEW_H} fill="url(#aheadGrid)" />

          <g
            transform={`translate(${VIEW_W / 2} ${VIEW_H / 2}) scale(${zoom}) translate(${
              -VIEW_W / 2
            } ${-VIEW_H / 2})`}
          >
            {/* Zone regions */}
            {zones.map((zone) => {
              if (!zone.polygon || zone.polygon.length < 3) return null;
              const pts = zone.polygon
                .map(([la, ln]) => {
                  const p = project(la, ln);
                  return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
                })
                .join(" ");
              const c = project(zone.center[0], zone.center[1]);
              const isBasin = zone.id === "zone-b";
              return (
                <g key={zone.id}>
                  <polygon
                    points={pts}
                    fill={
                      isBasin
                        ? darkTheme
                          ? "rgba(217,119,6,0.09)"
                          : "rgba(217,119,6,0.07)"
                        : darkTheme
                        ? "rgba(36,87,214,0.06)"
                        : "rgba(36,87,214,0.04)"
                    }
                    stroke={darkTheme ? "rgba(148,163,184,0.28)" : "rgba(100,116,139,0.28)"}
                    strokeDasharray="6 4"
                    strokeWidth="1.2"
                  />
                  <text
                    x={c.x - 135}
                    y={c.y + 4}
                    fontSize="11"
                    fontWeight="600"
                    fill={darkTheme ? "#94a3b8" : "#475569"}
                  >
                    {zone.name.split(" — ")[0]} · {zone.corridorRange}
                  </text>
                  {isBasin && (
                    <text
                      x={c.x - 135}
                      y={c.y + 18}
                      fontSize="9.5"
                      fill={darkTheme ? "#fbbf24" : "#b45309"}
                    >
                      Fog-prone river basin
                    </text>
                  )}
                </g>
              );
            })}

            {/* Road segments (Southbound solid, Northbound dashed opposite carriageway) */}
            {visibleSegments.map((seg) => {
              if (seg.coordinates.length < 2) return null;
              const isNorth = seg.direction.toLowerCase() === "northbound";
              const p1 = project(seg.coordinates[0][0], seg.coordinates[0][1]);
              const p2 = project(
                seg.coordinates[seg.coordinates.length - 1][0],
                seg.coordinates[seg.coordinates.length - 1][1]
              );
              const shiftX = isNorth ? 10 : -6;
              const hasHazard = activeHazards.some((h) => h.segmentId === seg.id);
              const stroke = hasHazard
                ? "#dc2626"
                : isNorth
                ? darkTheme
                  ? "#64748b"
                  : "#94a3b8"
                : darkTheme
                ? "#334155"
                : "#64748b";

              return (
                <g key={seg.id}>
                  <line
                    x1={p1.x + shiftX}
                    y1={p1.y}
                    x2={p2.x + shiftX}
                    y2={p2.y}
                    stroke={stroke}
                    strokeWidth={isNorth ? 4 : 7}
                    strokeLinecap="round"
                    strokeDasharray={isNorth ? "6 5" : undefined}
                    opacity={isNorth ? 0.72 : 0.9}
                  />
                  {/* Segment direction label */}
                  {!isNorth && (
                    <text
                      x={(p1.x + p2.x) / 2 - 58}
                      y={(p1.y + p2.y) / 2 + 4}
                      fontSize="9"
                      fontFamily="monospace"
                      fill={darkTheme ? "#cbd5e1" : "#334155"}
                    >
                      {seg.id} ↓
                    </text>
                  )}
                </g>
              );
            })}

            {/* Active Driver Route Polyline */}
            {routePointsStr && (
              <polyline
                points={routePointsStr}
                fill="none"
                stroke="#3b82f6"
                strokeWidth="5"
                strokeLinecap="round"
                strokeLinejoin="round"
                filter="url(#glowBlue)"
                transform="translate(-6 0)"
              />
            )}

            {/* Cameras */}
            {cameras.map((cam) => {
              const isOpp = cam.id.endsWith("-nb");
              if (isOpp && !showOpposite) return null;
              const pt = project(cam.lat, cam.lng);
              const x = pt.x + (isOpp ? 14 : -10);
              const y = pt.y;
              const color =
                cam.connectionStatus === "offline"
                  ? "#64748b"
                  : cam.connectionStatus === "stale" || cam.connectionStatus === "unreliable"
                  ? "#f97316"
                  : cam.connectionStatus === "delayed"
                  ? "#eab308"
                  : "#10b981";
              const shortId = cam.id.replace("cam-", "C").toUpperCase();

              return (
                <g
                  key={cam.id}
                  style={{ cursor: "pointer" }}
                  onMouseEnter={() =>
                    setHoveredLabel(`${cam.name} · ${cam.connectionStatus.toUpperCase()}`)
                  }
                  onMouseLeave={() => setHoveredLabel(null)}
                >
                  <circle
                    cx={x}
                    cy={y}
                    r={isOpp ? 9 : 11}
                    fill={darkTheme ? "#0f172a" : "#ffffff"}
                    stroke={color}
                    strokeWidth="2.5"
                  />
                  <text
                    x={x}
                    y={y + 3}
                    textAnchor="middle"
                    fontSize="7.5"
                    fontWeight="700"
                    fill={darkTheme ? "#f8fafc" : "#0f172a"}
                  >
                    {shortId}
                  </text>
                </g>
              );
            })}

            {/* Active Hazards */}
            {activeHazards.map((haz) => {
              const isOpp = haz.direction.toLowerCase() === "northbound";
              const pt = project(haz.lat, haz.lng);
              const x = pt.x + (isOpp ? 28 : -28);
              const y = pt.y;
              const color =
                haz.severity === "high"
                  ? "#ef4444"
                  : haz.severity === "warning"
                  ? "#f59e0b"
                  : "#3b82f6";

              return (
                <g
                  key={haz.hazardId}
                  style={{ cursor: "pointer" }}
                  onClick={() => onSelectHazard?.(haz)}
                  onMouseEnter={() =>
                    setHoveredLabel(
                      `${haz.title} (${haz.direction} · ${haz.status.replaceAll("_", " ")})`
                    )
                  }
                  onMouseLeave={() => setHoveredLabel(null)}
                >
                  <circle cx={x} cy={y} r="18" fill={color} opacity="0.22">
                    <animate
                      attributeName="r"
                      values="12;24;12"
                      dur="2.2s"
                      repeatCount="indefinite"
                    />
                    <animate
                      attributeName="opacity"
                      values="0.35;0.05;0.35"
                      dur="2.2s"
                      repeatCount="indefinite"
                    />
                  </circle>
                  <circle
                    cx={x}
                    cy={y}
                    r="11"
                    fill={color}
                    stroke="#ffffff"
                    strokeWidth="2"
                  />
                  <text
                    x={x}
                    y={y + 4}
                    textAnchor="middle"
                    fontSize="12"
                    fontWeight="800"
                    fill="#ffffff"
                  >
                    !
                  </text>
                </g>
              );
            })}

            {/* Destination Pin */}
            {destPt && (
              <g transform={`translate(${destPt.x - 6} ${destPt.y})`}>
                <circle r="8" fill="#10b981" stroke="#ffffff" strokeWidth="2.5" />
                {destinationLabel && (
                  <text
                    x="14"
                    y="4"
                    fontSize="10"
                    fontWeight="700"
                    fill={darkTheme ? "#6ee7b7" : "#065f46"}
                  >
                    {destinationLabel}
                  </text>
                )}
              </g>
            )}

            {/* Moving Vehicle Marker */}
            {vehiclePt && (
              <g
                transform={`translate(${vehiclePt.x - 6} ${vehiclePt.y}) rotate(${
                  vehicleHeadingDeg ?? 145
                })`}
              >
                <circle r="15" fill="rgba(37,99,235,0.22)" />
                <polygon
                  points="0,-13 9,10 0,5 -9,10"
                  fill="#2563eb"
                  stroke="#ffffff"
                  strokeWidth="2"
                />
              </g>
            )}
          </g>
        </svg>

        {hoveredLabel && (
          <div className="pointer-events-none absolute top-3 left-3 max-w-sm rounded-md bg-slate-900/90 px-3 py-1.5 text-[11px] font-medium text-white shadow">
            {hoveredLabel}
          </div>
        )}

        {/* Map Legend */}
        <div
          className={`absolute bottom-3 left-3 flex flex-wrap items-center gap-3 rounded-lg border px-3 py-1.5 text-[10px] shadow-sm ${
            darkTheme
              ? "border-slate-700 bg-[#0b1d33]/90 text-slate-200"
              : "border-slate-200 bg-white/95 text-slate-700"
          }`}
        >
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-4 rounded bg-blue-500" /> Active route
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-blue-600" /> Vehicle
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-emerald-500" /> Fresh camera
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-orange-500" /> Stale/degraded
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-red-500" /> Potential hazard
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-0.5 w-4 border-t-2 border-dashed border-slate-400" /> Northbound (opposite)
          </span>
        </div>
      </div>
    </div>
  );
}
