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
  vehicleLabel?: string;
  destination?: GeoCoord | null;
  destinationLabel?: string;
  isSimulated?: boolean;
  darkTheme?: boolean;
  compact?: boolean;
  fullHeight?: boolean;
  onSelectHazard?: (hazard: HazardCandidateRecord) => void;
}

const VIEW_W = 980;
const VIEW_H = 660;
const PAD = 64;

const KM_LABELS: Record<string, string> = {
  "cam-1": "KM 12",
  "cam-2": "KM 18",
  "cam-3": "KM 21",
  "cam-4": "KM 24",
  "cam-5": "KM 30",
  "cam-6": "KM 33",
  "cam-7": "KM 36",
  "cam-8": "KM 42",
  "cam-9": "KM 45",
};

export default function CorridorVectorMap({
  zones,
  segments,
  cameras,
  hazards,
  routePath = [],
  vehiclePosition = null,
  vehicleHeadingDeg = 145,
  vehicleLabel,
  destination = null,
  destinationLabel,
  isSimulated = true,
  darkTheme = false,
  compact = false,
  fullHeight = false,
  onSelectHazard,
}: CorridorVectorMapProps) {
  const [zoom, setZoom] = useState(1);
  const [showOpposite, setShowOpposite] = useState(true);
  const [selectedInfo, setSelectedInfo] = useState<{
    title: string;
    subtitle: string;
    detail: string;
    tone: "good" | "warn" | "danger" | "muted";
  } | null>(null);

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
    const padLat = 0.022;
    const padLng = 0.028;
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
        return `${(pt.x - 10).toFixed(1)},${pt.y.toFixed(1)}`;
      })
      .join(" ");
  }, [routePath, project]);

  const vehiclePt = vehiclePosition
    ? project(vehiclePosition.lat, vehiclePosition.lng)
    : null;
  const destPt = destination ? project(destination.lat, destination.lng) : null;
  const originPt = routePath.length > 0 ? project(routePath[0].lat, routePath[0].lng) : null;

  const activeHazards = hazards.filter(
    (h) => h.status !== "resolved" && h.status !== "expired" && h.status !== "dismissed"
  );

  const mapplsKeySet = Boolean(process.env.NEXT_PUBLIC_MAPPLS_API_KEY?.trim());
  const bgClass = darkTheme
    ? "bg-[#081526] border-slate-800/90 text-slate-100"
    : "bg-white border-slate-200 text-[#0b1d33]";
  const svgBg = darkTheme ? "#081426" : "#eef2f6";
  const gridStroke = darkTheme ? "rgba(51, 85, 130, 0.22)" : "rgba(148, 163, 184, 0.28)";

  // River crossing visual anchor across Zone B centroid (27.898, 77.619)
  const riverAnchor = project(27.892, 77.624);

  const heightClass = fullHeight
    ? "h-full min-h-[540px]"
    : compact
    ? "h-[380px]"
    : "h-[500px]";

  return (
    <div className={`relative flex flex-col overflow-hidden rounded-xl border ${bgClass} ${fullHeight ? "h-full" : ""}`}>
      {/* Compact Map Toolbar */}
      <div
        className={`flex flex-wrap items-center justify-between gap-2 border-b px-3.5 py-2 text-[11px] ${
          darkTheme
            ? "border-slate-800/90 bg-[#0b1d33]/95"
            : "border-slate-200 bg-slate-50"
        }`}
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold tracking-tight">NH-XX Highway Corridor</span>
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
              isSimulated
                ? "border border-amber-500/40 bg-amber-500/15 text-amber-400"
                : "border border-emerald-500/40 bg-emerald-500/15 text-emerald-500"
            }`}
          >
            {isSimulated ? "SIMULATION" : "LIVE"}
          </span>
          <span className={`hidden sm:inline text-[10px] ${darkTheme ? "text-slate-400" : "text-slate-500"}`}>
            {mapplsKeySet
              ? "Mappls SDK configured"
              : "Offline Vector Corridor (Demo fallback)"}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowOpposite((v) => !v)}
            className={`rounded-md border px-2 py-1 text-[10px] font-semibold transition ${
              showOpposite
                ? "border-blue-500/50 bg-blue-500/15 text-blue-300"
                : darkTheme
                ? "border-slate-700 text-slate-400"
                : "border-slate-300 text-slate-600"
            }`}
          >
            {showOpposite ? "Opposite Lane ON" : "Opposite Lane OFF"}
          </button>
          <button
            type="button"
            aria-label="Zoom out"
            onClick={() => setZoom((z) => Math.max(0.85, Number((z - 0.15).toFixed(2))))}
            className={`rounded-md border px-2 py-1 text-[11px] font-bold ${
              darkTheme
                ? "border-slate-700 bg-slate-900/70 text-slate-200 hover:bg-slate-800"
                : "border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
            }`}
          >
            −
          </button>
          <button
            type="button"
            aria-label="Reset zoom"
            onClick={() => setZoom(1)}
            className={`rounded-md border px-2 py-1 text-[10px] font-mono ${
              darkTheme
                ? "border-slate-700 bg-slate-900/70 text-slate-300 hover:bg-slate-800"
                : "border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
            }`}
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            type="button"
            aria-label="Zoom in"
            onClick={() => setZoom((z) => Math.min(2.2, Number((z + 0.15).toFixed(2))))}
            className={`rounded-md border px-2 py-1 text-[11px] font-bold ${
              darkTheme
                ? "border-slate-700 bg-slate-900/70 text-slate-200 hover:bg-slate-800"
                : "border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
            }`}
          >
            +
          </button>
        </div>
      </div>

      {/* Main Map Surface */}
      <div className={`relative w-full flex-1 overflow-hidden ${heightClass}`}>
        <svg
          viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
          className="h-full w-full select-none"
          style={{ background: svgBg }}
          role="img"
          aria-label="NH-XX interactive highway corridor map with route, vehicle heading, cameras, and hazards"
          onClick={() => setSelectedInfo(null)}
        >
          <defs>
            <pattern id="navGridMajor" width="90" height="90" patternUnits="userSpaceOnUse">
              <path d="M 90 0 L 0 0 0 90" fill="none" stroke={gridStroke} strokeWidth="1" />
            </pattern>
            <radialGradient id="fogBankGrad" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="rgba(251, 191, 36, 0.28)" />
              <stop offset="70%" stopColor="rgba(148, 163, 184, 0.14)" />
              <stop offset="100%" stopColor="rgba(148, 163, 184, 0)" />
            </radialGradient>
            <radialGradient id="radarCone" cx="50%" cy="80%" r="70%">
              <stop offset="0%" stopColor="rgba(59, 130, 246, 0.45)" />
              <stop offset="100%" stopColor="rgba(59, 130, 246, 0)" />
            </radialGradient>
          </defs>

          <rect width={VIEW_W} height={VIEW_H} fill="url(#navGridMajor)" />

          <g
            transform={`translate(${VIEW_W / 2} ${VIEW_H / 2}) scale(${zoom}) translate(${
              -VIEW_W / 2
            } ${-VIEW_H / 2})`}
          >
            {/* Subtle river contour crossing Zone B */}
            <path
              d={`M ${riverAnchor.x - 240} ${riverAnchor.y + 42} Q ${riverAnchor.x - 80} ${
                riverAnchor.y - 12
              }, ${riverAnchor.x + 12} ${riverAnchor.y + 6} T ${riverAnchor.x + 270} ${
                riverAnchor.y - 36
              }`}
              fill="none"
              stroke={darkTheme ? "rgba(56, 189, 248, 0.16)" : "rgba(14, 165, 233, 0.25)"}
              strokeWidth="22"
              strokeLinecap="round"
            />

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
                          ? "rgba(245, 158, 11, 0.06)"
                          : "rgba(245, 158, 11, 0.06)"
                        : darkTheme
                        ? "rgba(59, 130, 246, 0.03)"
                        : "rgba(59, 130, 246, 0.03)"
                    }
                    stroke={darkTheme ? "rgba(148, 163, 184, 0.2)" : "rgba(100, 116, 139, 0.25)"}
                    strokeDasharray="8 6"
                    strokeWidth="1.2"
                  />
                  <text
                    x={c.x - 190}
                    y={c.y - 2}
                    fontSize="12"
                    fontWeight="700"
                    fill={darkTheme ? "#94a3b8" : "#475569"}
                  >
                    {zone.name.split(" — ")[0]}
                  </text>
                  <text
                    x={c.x - 190}
                    y={c.y + 14}
                    fontSize="10"
                    fontFamily="monospace"
                    fill={darkTheme ? "#64748b" : "#64748b"}
                  >
                    {zone.corridorRange}
                  </text>
                  {isBasin && (
                    <text
                      x={c.x - 190}
                      y={c.y + 29}
                      fontSize="10"
                      fontWeight="600"
                      fill={darkTheme ? "#fbbf24" : "#b45309"}
                    >
                      Fog-prone basin
                    </text>
                  )}
                </g>
              );
            })}

            {/* Atmospheric fog indicator overlay on affected segments */}
            {activeHazards
              .filter((h) => h.hazardCategory === "fog_advisory" && h.direction.toLowerCase() === "southbound")
              .map((h) => {
                const pt = project(h.lat, h.lng);
                return (
                  <circle
                    key={`fog-${h.hazardId}`}
                    cx={pt.x - 10}
                    cy={pt.y}
                    r="58"
                    fill="url(#fogBankGrad)"
                    style={{ pointerEvents: "none" }}
                  />
                );
              })}

            {/* Dual-carriageway expressway roadbed */}
            {visibleSegments.map((seg) => {
              if (seg.coordinates.length < 2) return null;
              const isNorth = seg.direction.toLowerCase() === "northbound";
              const p1 = project(seg.coordinates[0][0], seg.coordinates[0][1]);
              const p2 = project(
                seg.coordinates[seg.coordinates.length - 1][0],
                seg.coordinates[seg.coordinates.length - 1][1]
              );
              const shiftX = isNorth ? 14 : -10;
              const hasActiveHazard = activeHazards.some(
                (h) => h.segmentId === seg.id && h.direction.toLowerCase() === seg.direction.toLowerCase()
              );

              return (
                <g key={seg.id}>
                  {/* Outer road casing */}
                  <line
                    x1={p1.x + shiftX}
                    y1={p1.y}
                    x2={p2.x + shiftX}
                    y2={p2.y}
                    stroke={darkTheme ? "#16243a" : "#cbd5e1"}
                    strokeWidth={isNorth ? 11 : 15}
                    strokeLinecap="round"
                  />
                  {/* Inner carriageway surface */}
                  <line
                    x1={p1.x + shiftX}
                    y1={p1.y}
                    x2={p2.x + shiftX}
                    y2={p2.y}
                    stroke={
                      hasActiveHazard
                        ? isNorth
                          ? "#78350f"
                          : "#991b1b"
                        : isNorth
                        ? darkTheme
                          ? "#1e293b"
                          : "#94a3b8"
                        : darkTheme
                        ? "#273a54"
                        : "#64748b"
                    }
                    strokeWidth={isNorth ? 7 : 11}
                    strokeLinecap="round"
                  />
                  {/* Center lane dashed divider */}
                  <line
                    x1={p1.x + shiftX}
                    y1={p1.y}
                    x2={p2.x + shiftX}
                    y2={p2.y}
                    stroke={
                      isNorth
                        ? darkTheme
                          ? "rgba(148,163,184,0.35)"
                          : "rgba(255,255,255,0.65)"
                        : "rgba(255,255,255,0.45)"
                    }
                    strokeWidth="1.2"
                    strokeDasharray={isNorth ? "6 7" : "8 8"}
                  />
                  {/* Segment name pill on Southbound */}
                  {!isNorth && (
                    <g
                      transform={`translate(${(p1.x + p2.x) / 2 - 74} ${
                        (p1.y + p2.y) / 2 - 8
                      })`}
                    >
                      <rect
                        width="54"
                        height="16"
                        rx="4"
                        fill={darkTheme ? "rgba(15,23,42,0.85)" : "rgba(255,255,255,0.92)"}
                        stroke={darkTheme ? "#334155" : "#cbd5e1"}
                        strokeWidth="0.8"
                      />
                      <text
                        x="27"
                        y="11"
                        textAnchor="middle"
                        fontSize="9"
                        fontFamily="monospace"
                        fontWeight="700"
                        fill={darkTheme ? "#cbd5e1" : "#334155"}
                      >
                        {seg.id} ↓
                      </text>
                    </g>
                  )}
                </g>
              );
            })}

            {/* Active Driver Route Polyline */}
            {routePointsStr && (
              <>
                <polyline
                  points={routePointsStr}
                  fill="none"
                  stroke="#1d4ed8"
                  strokeWidth="9"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  opacity="0.35"
                />
                <polyline
                  points={routePointsStr}
                  fill="none"
                  stroke="#3b82f6"
                  strokeWidth="5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <polyline
                  points={routePointsStr}
                  fill="none"
                  stroke="#bfdbfe"
                  strokeWidth="2"
                  strokeDasharray="6 12"
                  strokeLinecap="round"
                >
                  <animate
                    attributeName="stroke-dashoffset"
                    values="36;0"
                    dur="1.4s"
                    repeatCount="indefinite"
                  />
                </polyline>
              </>
            )}

            {/* Origin Marker */}
            {originPt && (
              <g transform={`translate(${originPt.x - 10} ${originPt.y})`}>
                <circle r="7" fill="#0f172a" stroke="#60a5fa" strokeWidth="3" />
                <text
                  x="16"
                  y="4"
                  fontSize="10"
                  fontWeight="700"
                  fill={darkTheme ? "#93c5fd" : "#1d4ed8"}
                >
                  START · KM 10
                </text>
              </g>
            )}

            {/* Cameras */}
            {cameras.map((cam) => {
              const isOpp = cam.id.endsWith("-nb");
              if (isOpp && !showOpposite) return null;
              const pt = project(cam.lat, cam.lng);
              const x = pt.x + (isOpp ? 28 : -30);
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
              const km = KM_LABELS[cam.id];

              return (
                <g
                  key={cam.id}
                  style={{ cursor: "pointer" }}
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedInfo({
                      title: cam.name,
                      subtitle: `${cam.segmentId} · ${isOpp ? "Northbound (opposite)" : "Southbound"}`,
                      detail: `Status: ${cam.connectionStatus.toUpperCase()} · ${cam.reliabilityNote}`,
                      tone:
                        cam.connectionStatus === "online"
                          ? "good"
                          : cam.connectionStatus === "offline"
                          ? "muted"
                          : "warn",
                    });
                  }}
                >
                  <circle
                    cx={x}
                    cy={y}
                    r="11"
                    fill={darkTheme ? "#0b192c" : "#ffffff"}
                    stroke={color}
                    strokeWidth="2.5"
                  />
                  <text
                    x={x}
                    y={y + 3.5}
                    textAnchor="middle"
                    fontSize="8"
                    fontWeight="800"
                    fill={darkTheme ? "#f8fafc" : "#0f172a"}
                  >
                    {shortId}
                  </text>
                  {km && !isOpp && (
                    <text
                      x={x - 16}
                      y={y + 3.5}
                      textAnchor="end"
                      fontSize="9"
                      fontFamily="monospace"
                      fontWeight="600"
                      fill={darkTheme ? "#64748b" : "#475569"}
                    >
                      {km}
                    </text>
                  )}
                </g>
              );
            })}

            {/* Active Hazards (pulse + crisp icon badge) */}
            {activeHazards.map((haz) => {
              const isOpp = haz.direction.toLowerCase() === "northbound";
              const pt = project(haz.lat, haz.lng);
              const x = pt.x + (isOpp ? 52 : -10);
              const y = pt.y;
              const isRejected = Boolean(haz.rejectionReason);
              const color = isRejected
                ? "#64748b"
                : haz.severity === "high"
                ? "#ef4444"
                : haz.severity === "warning"
                ? "#f59e0b"
                : "#3b82f6";

              return (
                <g
                  key={haz.hazardId}
                  style={{ cursor: "pointer" }}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectHazard?.(haz);
                    setSelectedInfo({
                      title: haz.title,
                      subtitle: `${haz.segmentId} · ${haz.direction}${
                        isRejected ? " · FILTERED OUT" : ""
                      }`,
                      detail: isRejected
                        ? haz.rejectionReason ?? "Not route-relevant"
                        : `${haz.summary} (Confidence ${haz.confidence.toFixed(2)}, ${haz.observationCount} obs)`,
                      tone: isRejected ? "muted" : haz.severity === "high" ? "danger" : "warn",
                    });
                  }}
                >
                  {!isRejected && (
                    <circle cx={x} cy={y} r="22" fill={color} opacity="0.2">
                      <animate
                        attributeName="r"
                        values="14;28;14"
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
                  )}
                  <circle
                    cx={x}
                    cy={y}
                    r="13"
                    fill={color}
                    stroke="#ffffff"
                    strokeWidth="2.5"
                  />
                  <text
                    x={x}
                    y={y + 4.5}
                    textAnchor="middle"
                    fontSize="13"
                    fontWeight="900"
                    fill="#ffffff"
                  >
                    {isRejected ? "×" : "!"}
                  </text>
                  {isRejected && (
                    <text
                      x={x + 18}
                      y={y + 3}
                      fontSize="9"
                      fontWeight="700"
                      fill={darkTheme ? "#94a3b8" : "#475569"}
                    >
                      Opp. lane (ignored)
                    </text>
                  )}
                </g>
              );
            })}

            {/* Destination Pin */}
            {destPt && (
              <g transform={`translate(${destPt.x - 10} ${destPt.y})`}>
                <circle r="10" fill="#10b981" stroke="#ffffff" strokeWidth="3" />
                <text
                  x="16"
                  y="4"
                  fontSize="11"
                  fontWeight="700"
                  fill={darkTheme ? "#6ee7b7" : "#047857"}
                >
                  {destinationLabel ?? "Destination"}
                </text>
              </g>
            )}

            {/* Prominent Moving Vehicle Navigation Puck (smooth CSS transition synced to backend clock) */}
            {vehiclePt && (
              <g
                style={{
                  transform: `translate(${(vehiclePt.x - 10).toFixed(1)}px, ${vehiclePt.y.toFixed(1)}px)`,
                  transition: "transform 0.75s linear",
                }}
              >
                <g transform={`rotate(${vehicleHeadingDeg ?? 145})`}>
                  {/* Forward visibility/navigation cone */}
                  <path d="M 0 0 L -22 -42 A 46 46 0 0 1 22 -42 Z" fill="url(#radarCone)" />
                  <circle r="20" fill="rgba(59, 130, 246, 0.25)" />
                  <circle r="13" fill="#2563eb" stroke="#ffffff" strokeWidth="3" />
                  <polygon points="0,-8 6,6 0,3 -6,6" fill="#ffffff" />
                </g>
                {vehicleLabel && (
                  <g transform="translate(22 -12)">
                    <rect
                      width="92"
                      height="20"
                      rx="5"
                      fill="rgba(15, 23, 42, 0.92)"
                      stroke="#3b82f6"
                      strokeWidth="1"
                    />
                    <text
                      x="46"
                      y="13.5"
                      textAnchor="middle"
                      fontSize="9.5"
                      fontWeight="700"
                      fill="#dbeafe"
                    >
                      {vehicleLabel}
                    </text>
                  </g>
                )}
              </g>
            )}
          </g>
        </svg>

        {/* Click-to-inspect Popup */}
        {selectedInfo && (
          <div className="absolute top-3 right-3 z-20 max-w-xs rounded-xl border border-slate-700 bg-[#0b1d33]/95 p-3 text-xs text-white shadow-xl backdrop-blur">
            <div className="flex items-start justify-between gap-2">
              <p className="font-semibold leading-snug">{selectedInfo.title}</p>
              <button
                type="button"
                aria-label="Close details"
                onClick={() => setSelectedInfo(null)}
                className="text-slate-400 hover:text-white"
              >
                ×
              </button>
            </div>
            <p className="mt-0.5 text-[10px] font-mono text-blue-300">{selectedInfo.subtitle}</p>
            <p className="mt-1.5 text-[11px] leading-relaxed text-slate-300">{selectedInfo.detail}</p>
          </div>
        )}

        {/* Compact Legend */}
        <div
          className={`absolute bottom-3 left-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border px-3 py-1.5 text-[10px] font-medium shadow-md backdrop-blur ${
            darkTheme
              ? "border-slate-700/80 bg-[#0b1d33]/90 text-slate-200"
              : "border-slate-200 bg-white/95 text-slate-700"
          }`}
        >
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-4 rounded-full bg-blue-500" /> Route
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-blue-600 ring-2 ring-white" /> Vehicle
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-emerald-500" /> Fresh Cam
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-orange-500" /> Stale
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-red-500" /> Hazard
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-slate-500" /> Filtered (Opp.)
          </span>
        </div>
      </div>
    </div>
  );
}
