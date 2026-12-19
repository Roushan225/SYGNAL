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
  editorialTheme?: boolean;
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
  editorialTheme = false,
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
  const riverAnchor = project(27.892, 77.624);

  // Palette switches cleanly: editorial (red/black/white matching landing hero), dark, or light admin
  const isEd = editorialTheme;
  const bgClass = isEd
    ? "bg-white border-[#15120f]/15 text-[#15120f] shadow-[0_12px_36px_rgba(21,18,15,0.06)]"
    : darkTheme
    ? "bg-[#081526] border-slate-800/90 text-slate-100"
    : "bg-white border-slate-200 text-[#0b1d33]";
  const toolbarClass = isEd
    ? "border-[#15120f]/10 bg-[#f7f5f1] text-[#15120f]"
    : darkTheme
    ? "border-slate-800/90 bg-[#0b1d33]/95"
    : "border-slate-200 bg-slate-50";
  const svgBg = isEd ? "#f3efe8" : darkTheme ? "#081426" : "#eef2f6";
  const gridStroke = isEd
    ? "rgba(21, 18, 15, 0.065)"
    : darkTheme
    ? "rgba(51, 85, 130, 0.22)"
    : "rgba(148, 163, 184, 0.28)";
  const accentColor = isEd ? "#e10600" : "#2563eb";
  const routeStroke = isEd ? "#15120f" : "#3b82f6";
  const heightClass = fullHeight
    ? "h-full min-h-[540px]"
    : compact
    ? "h-[380px]"
    : "h-[500px]";

  return (
    <div
      className={`relative flex flex-col overflow-hidden rounded-2xl border ${bgClass} ${
        fullHeight ? "h-full" : ""
      }`}
    >
      {/* Compact Toolbar */}
      <div
        className={`flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5 text-[11px] ${toolbarClass}`}
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-bold tracking-tight">NH-XX Corridor</span>
          <span
            className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
              isEd
                ? isSimulated
                  ? "bg-[#15120f] text-white"
                  : "bg-[#e10600] text-white"
                : isSimulated
                ? "border border-amber-500/40 bg-amber-500/15 text-amber-400"
                : "border border-emerald-500/40 bg-emerald-500/15 text-emerald-500"
            }`}
          >
            {isSimulated ? "SIMULATION" : "LIVE"}
          </span>
          <span
            className={`hidden sm:inline text-[10px] ${
              isEd ? "text-[#6b645c]" : darkTheme ? "text-slate-400" : "text-slate-500"
            }`}
          >
            {mapplsKeySet
              ? "Mappls SDK configured"
              : "Offline Vector Corridor (Demo fallback)"}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowOpposite((v) => !v)}
            className={`rounded-full border px-2.5 py-1 text-[10px] font-semibold transition ${
              isEd
                ? showOpposite
                  ? "border-[#15120f] bg-[#15120f] text-white"
                  : "border-[#15120f]/20 bg-white text-[#15120f]"
                : showOpposite
                ? "border-blue-500/50 bg-blue-500/15 text-blue-300"
                : "border-slate-300 text-slate-600"
            }`}
          >
            {showOpposite ? "Opposite Lane ON" : "Opposite Lane OFF"}
          </button>
          <button
            type="button"
            aria-label="Zoom out"
            onClick={() => setZoom((z) => Math.max(0.85, Number((z - 0.15).toFixed(2))))}
            className={`rounded-full border px-2.5 py-1 text-[11px] font-bold transition ${
              isEd
                ? "border-[#15120f]/20 bg-white text-[#15120f] hover:border-[#15120f]"
                : "border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
            }`}
          >
            −
          </button>
          <button
            type="button"
            aria-label="Reset zoom"
            onClick={() => setZoom(1)}
            className={`rounded-full border px-2.5 py-1 text-[10px] font-mono ${
              isEd
                ? "border-[#15120f]/20 bg-white text-[#15120f]"
                : "border-slate-300 bg-white text-slate-700"
            }`}
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            type="button"
            aria-label="Zoom in"
            onClick={() => setZoom((z) => Math.min(2.2, Number((z + 0.15).toFixed(2))))}
            className={`rounded-full border px-2.5 py-1 text-[11px] font-bold transition ${
              isEd
                ? "border-[#15120f]/20 bg-white text-[#15120f] hover:border-[#15120f]"
                : "border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
            }`}
          >
            +
          </button>
        </div>
      </div>

      {/* Map Surface */}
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
            <pattern id="sygnalGrid" width="80" height="80" patternUnits="userSpaceOnUse">
              <path d="M 80 0 L 0 0 0 80" fill="none" stroke={gridStroke} strokeWidth="1" />
            </pattern>
            <radialGradient id="sygnalFogGrad" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="rgba(225, 6, 0, 0.22)" />
              <stop offset="60%" stopColor="rgba(225, 6, 0, 0.08)" />
              <stop offset="100%" stopColor="rgba(225, 6, 0, 0)" />
            </radialGradient>
            <radialGradient id="sygnalCone" cx="50%" cy="85%" r="75%">
              <stop
                offset="0%"
                stopColor={isEd ? "rgba(225, 6, 0, 0.40)" : "rgba(59, 130, 246, 0.45)"}
              />
              <stop
                offset="100%"
                stopColor={isEd ? "rgba(225, 6, 0, 0)" : "rgba(59, 130, 246, 0)"}
              />
            </radialGradient>
          </defs>

          <rect width={VIEW_W} height={VIEW_H} fill="url(#sygnalGrid)" />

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
              stroke={isEd ? "rgba(21, 18, 15, 0.07)" : "rgba(56, 189, 248, 0.16)"}
              strokeWidth="20"
              strokeLinecap="round"
            />

            {/* Zones */}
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
                      isEd
                        ? isBasin
                          ? "rgba(225, 6, 0, 0.045)"
                          : "rgba(21, 18, 15, 0.015)"
                        : isBasin
                        ? "rgba(245, 158, 11, 0.06)"
                        : "rgba(59, 130, 246, 0.03)"
                    }
                    stroke={
                      isEd
                        ? isBasin
                          ? "rgba(225, 6, 0, 0.30)"
                          : "rgba(21, 18, 15, 0.18)"
                        : "rgba(148, 163, 184, 0.25)"
                    }
                    strokeDasharray="7 5"
                    strokeWidth="1.2"
                  />
                  <text
                    x={c.x - 190}
                    y={c.y - 2}
                    fontSize="12"
                    fontWeight="800"
                    fill={isEd ? "#15120f" : darkTheme ? "#94a3b8" : "#475569"}
                  >
                    {zone.name.split(" — ")[0]}
                  </text>
                  <text
                    x={c.x - 190}
                    y={c.y + 13}
                    fontSize="10"
                    fontFamily="monospace"
                    fill={isEd ? "#6b645c" : "#64748b"}
                  >
                    {zone.corridorRange}
                  </text>
                  {isBasin && (
                    <text
                      x={c.x - 190}
                      y={c.y + 28}
                      fontSize="10"
                      fontWeight="700"
                      fill={isEd ? "#e10600" : "#b45309"}
                    >
                      Fog-prone basin
                    </text>
                  )}
                </g>
              );
            })}

            {/* Red atmospheric tail-light fog glow over active fog advisories */}
            {activeHazards
              .filter(
                (h) =>
                  h.hazardCategory === "fog_advisory" &&
                  h.direction.toLowerCase() === "southbound"
              )
              .map((h) => {
                const pt = project(h.lat, h.lng);
                return (
                  <circle
                    key={`fog-${h.hazardId}`}
                    cx={pt.x - 10}
                    cy={pt.y}
                    r="64"
                    fill="url(#sygnalFogGrad)"
                    style={{ pointerEvents: "none" }}
                  />
                );
              })}

            {/* Dual-carriageway expressway */}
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
                (h) =>
                  h.segmentId === seg.id &&
                  h.direction.toLowerCase() === seg.direction.toLowerCase() &&
                  !h.rejectionReason
              );

              return (
                <g key={seg.id}>
                  <line
                    x1={p1.x + shiftX}
                    y1={p1.y}
                    x2={p2.x + shiftX}
                    y2={p2.y}
                    stroke={isEd ? "#ffffff" : darkTheme ? "#16243a" : "#cbd5e1"}
                    strokeWidth={isNorth ? 12 : 17}
                    strokeLinecap="round"
                  />
                  <line
                    x1={p1.x + shiftX}
                    y1={p1.y}
                    x2={p2.x + shiftX}
                    y2={p2.y}
                    stroke={
                      hasActiveHazard
                        ? "#e10600"
                        : isNorth
                        ? isEd
                          ? "#bfb8ae"
                          : "#64748b"
                        : isEd
                        ? "#2b2622"
                        : "#334155"
                    }
                    strokeWidth={isNorth ? 7 : 12}
                    strokeLinecap="round"
                  />
                  <line
                    x1={p1.x + shiftX}
                    y1={p1.y}
                    x2={p2.x + shiftX}
                    y2={p2.y}
                    stroke="rgba(255,255,255,0.55)"
                    strokeWidth="1.2"
                    strokeDasharray={isNorth ? "5 7" : "8 8"}
                  />
                  {!isNorth && (
                    <g
                      transform={`translate(${(p1.x + p2.x) / 2 - 76} ${
                        (p1.y + p2.y) / 2 - 8
                      })`}
                    >
                      <rect
                        width="54"
                        height="16"
                        rx="4"
                        fill={isEd ? "#ffffff" : darkTheme ? "rgba(15,23,42,0.85)" : "#ffffff"}
                        stroke={isEd ? "rgba(21,18,15,0.22)" : "#cbd5e1"}
                        strokeWidth="1"
                      />
                      <text
                        x="27"
                        y="11"
                        textAnchor="middle"
                        fontSize="9"
                        fontFamily="monospace"
                        fontWeight="700"
                        fill={isEd ? "#15120f" : "#334155"}
                      >
                        {seg.id} ↓
                      </text>
                    </g>
                  )}
                </g>
              );
            })}

            {/* Active Route Polyline */}
            {routePointsStr && (
              <>
                <polyline
                  points={routePointsStr}
                  fill="none"
                  stroke={routeStroke}
                  strokeWidth="5.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <polyline
                  points={routePointsStr}
                  fill="none"
                  stroke={isEd ? "#f7f5f1" : "#bfdbfe"}
                  strokeWidth="2"
                  strokeDasharray="6 14"
                  strokeLinecap="round"
                >
                  <animate
                    attributeName="stroke-dashoffset"
                    values="40;0"
                    dur="1.4s"
                    repeatCount="indefinite"
                  />
                </polyline>
              </>
            )}

            {/* Origin Marker */}
            {originPt && (
              <g transform={`translate(${originPt.x - 10} ${originPt.y})`}>
                <circle r="7" fill="#ffffff" stroke="#15120f" strokeWidth="3.5" />
                <text
                  x="16"
                  y="4"
                  fontSize="10"
                  fontWeight="800"
                  fill={isEd ? "#15120f" : "#93c5fd"}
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
              const ringColor =
                cam.connectionStatus === "offline"
                  ? "#9ca3af"
                  : cam.connectionStatus === "stale" || cam.connectionStatus === "unreliable"
                  ? "#e10600"
                  : cam.connectionStatus === "delayed"
                  ? "#d97706"
                  : "#15120f";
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
                    });
                  }}
                >
                  <circle
                    cx={x}
                    cy={y}
                    r="11"
                    fill={isEd ? "#ffffff" : darkTheme ? "#0b192c" : "#ffffff"}
                    stroke={isEd ? ringColor : cam.connectionStatus === "online" ? "#10b981" : "#f97316"}
                    strokeWidth="2.5"
                  />
                  <text
                    x={x}
                    y={y + 3.5}
                    textAnchor="middle"
                    fontSize="8"
                    fontWeight="800"
                    fill={isEd ? "#15120f" : darkTheme ? "#f8fafc" : "#0f172a"}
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
                      fontWeight="700"
                      fill={isEd ? "#6b645c" : "#475569"}
                    >
                      {km}
                    </text>
                  )}
                </g>
              );
            })}

            {/* Active Hazards */}
            {activeHazards.map((haz) => {
              const isOpp = haz.direction.toLowerCase() === "northbound";
              const pt = project(haz.lat, haz.lng);
              const x = pt.x + (isOpp ? 52 : -10);
              const y = pt.y;
              const isRejected = Boolean(haz.rejectionReason);
              const color = isRejected ? "#6b645c" : "#e10600";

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
                    });
                  }}
                >
                  {!isRejected && (
                    <circle cx={x} cy={y} r="24" fill={color} opacity="0.22">
                      <animate
                        attributeName="r"
                        values="14;32;14"
                        dur="2.1s"
                        repeatCount="indefinite"
                      />
                      <animate
                        attributeName="opacity"
                        values="0.38;0.04;0.38"
                        dur="2.1s"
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
                      fontSize="9.5"
                      fontWeight="700"
                      fill={isEd ? "#6b645c" : "#94a3b8"}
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
                <circle r="10" fill={isEd ? "#15120f" : "#10b981"} stroke="#ffffff" strokeWidth="3" />
                <circle r="3.5" fill={isEd ? "#e10600" : "#ffffff"} />
                <text
                  x="16"
                  y="4"
                  fontSize="11"
                  fontWeight="800"
                  fill={isEd ? "#15120f" : "#047857"}
                >
                  {destinationLabel ?? "Destination"}
                </text>
              </g>
            )}

            {/* Prominent Moving Vehicle Navigation Puck */}
            {vehiclePt && (
              <g
                style={{
                  transform: `translate(${(vehiclePt.x - 10).toFixed(1)}px, ${vehiclePt.y.toFixed(1)}px)`,
                  transition: "transform 0.75s linear",
                }}
              >
                <g transform={`rotate(${vehicleHeadingDeg ?? 145})`}>
                  <path d="M 0 0 L -24 -44 A 48 48 0 0 1 24 -44 Z" fill="url(#sygnalCone)" />
                  <circle r="20" fill={isEd ? "rgba(225,6,0,0.14)" : "rgba(59,130,246,0.25)"} />
                  <circle
                    r="13"
                    fill={accentColor}
                    stroke="#ffffff"
                    strokeWidth="3"
                  />
                  <polygon points="0,-8 6,6 0,3 -6,6" fill="#ffffff" />
                </g>
                {vehicleLabel && (
                  <g transform="translate(22 -12)">
                    <rect
                      width="102"
                      height="21"
                      rx="10"
                      fill="#15120f"
                      stroke="#ffffff"
                      strokeWidth="1.2"
                    />
                    <text
                      x="51"
                      y="14"
                      textAnchor="middle"
                      fontSize="9.5"
                      fontWeight="700"
                      fill="#f7f5f1"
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
          <div
            className={`absolute top-3 right-3 z-20 max-w-xs rounded-xl border p-3.5 text-xs shadow-xl ${
              isEd
                ? "border-[#15120f] bg-[#15120f] text-white"
                : "border-slate-700 bg-[#0b1d33]/95 text-white"
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <p className="font-semibold leading-snug">{selectedInfo.title}</p>
              <button
                type="button"
                aria-label="Close details"
                onClick={() => setSelectedInfo(null)}
                className="text-white/60 hover:text-white"
              >
                ×
              </button>
            </div>
            <p className={`mt-0.5 text-[10px] font-mono ${isEd ? "text-[#ff6b66]" : "text-blue-300"}`}>
              {selectedInfo.subtitle}
            </p>
            <p className="mt-1.5 text-[11px] leading-relaxed text-white/80">
              {selectedInfo.detail}
            </p>
          </div>
        )}

        {/* Editorial Legend */}
        <div
          className={`absolute bottom-3 left-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-full border px-3.5 py-1.5 text-[10px] font-semibold shadow-sm backdrop-blur ${
            isEd
              ? "border-[#15120f]/15 bg-white/95 text-[#15120f]"
              : darkTheme
              ? "border-slate-700/80 bg-[#0b1d33]/90 text-slate-200"
              : "border-slate-200 bg-white/95 text-slate-700"
          }`}
        >
          <span className="inline-flex items-center gap-1.5">
            <span className={`h-2 w-4 rounded-full ${isEd ? "bg-[#15120f]" : "bg-blue-500"}`} /> Route
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className={`h-2.5 w-2.5 rounded-full ${isEd ? "bg-[#e10600]" : "bg-blue-600"} ring-2 ring-white`} /> Vehicle
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#e10600]" /> Hazard
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#6b645c]" /> Opp. Ignored
          </span>
        </div>
      </div>
    </div>
  );
}
