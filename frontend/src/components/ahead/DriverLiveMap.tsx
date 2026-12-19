"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type LType from "leaflet";
import "leaflet/dist/leaflet.css";
import type { MapRouteResult, SafeStop } from "@/lib/ahead/map-provider";
import type {
  Camera,
  DriverRouteWarning,
  GeoCoord,
  HazardCandidateRecord,
  RoadSegment,
  Zone,
} from "@/lib/ahead/types";

type TileStyle = "osm" | "esri" | "dark" | "sat";

const TILE_CONFIG: Record<
  TileStyle,
  { url: string; attribution: string; label: string; maxZoom?: number }
> = {
  osm: {
    label: "OSM",
    url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors',
    maxZoom: 19,
  },
  esri: {
    label: "Streets",
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}",
    attribution: "Tiles &copy; Esri &mdash; Source: Esri, TomTom, Garmin, OSM",
    maxZoom: 19,
  },
  dark: {
    label: "Dark",
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}",
    attribution: "Tiles &copy; Esri &mdash; Esri, DeLorme, NAVTEQ",
    maxZoom: 16,
  },
  sat: {
    label: "Satellite",
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    attribution: "Tiles &copy; Esri &mdash; Earthstar Geographics",
    maxZoom: 18,
  },
};

export interface DriverLiveMapProps {
  zones: Zone[];
  segments: RoadSegment[];
  cameras: Camera[];
  hazards: HazardCandidateRecord[];
  warnings?: DriverRouteWarning[];
  routePath?: GeoCoord[];
  alternateRoutes?: MapRouteResult[];
  safeStops?: SafeStop[];
  vehiclePosition?: GeoCoord | null;
  vehicleHeadingDeg?: number;
  vehicleLabel?: string;
  gpsAccuracyMeters?: number | null;
  destination?: GeoCoord | null;
  destinationLabel?: string;
  origin?: GeoCoord | null;
  isSimulated?: boolean;
  isNavigating?: boolean;
  onSelectAlternateRoute?: (index: number) => void;
  onSelectSafeStop?: (stop: SafeStop) => void;
  onPickDestination?: (coord: GeoCoord) => void;
  onSwitchToSchematic?: () => void;
}

function escapeHtml(raw: string): string {
  return raw
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function splitPolylineAtPoint(
  path: GeoCoord[],
  target: GeoCoord
): { traveled: [number, number][]; remaining: [number, number][] } {
  if (path.length < 2) {
    const coords = path.map((p) => [p.lat, p.lng] as [number, number]);
    return { traveled: [], remaining: coords };
  }

  const cosLat = Math.cos((target.lat * Math.PI) / 180);
  let bestSegIdx = 0;
  let bestDistSq = Infinity;
  let bestProj: [number, number] = [path[0].lat, path[0].lng];

  for (let i = 0; i < path.length - 1; i += 1) {
    const a = path[i];
    const b = path[i + 1];
    const dx = (b.lng - a.lng) * cosLat;
    const dy = b.lat - a.lat;
    const lenSq = dx * dx + dy * dy;
    const t =
      lenSq < 1e-12
        ? 0
        : Math.max(
            0,
            Math.min(1, ((target.lng - a.lng) * cosLat * dx + (target.lat - a.lat) * dy) / lenSq)
          );
    const pLat = a.lat + (b.lat - a.lat) * t;
    const pLng = a.lng + (b.lng - a.lng) * t;
    const ex = (target.lng - pLng) * cosLat;
    const ey = target.lat - pLat;
    const dSq = ex * ex + ey * ey;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestSegIdx = i;
      bestProj = [pLat, pLng];
    }
  }

  const traveled: [number, number][] = [];
  for (let i = 0; i <= bestSegIdx; i += 1) {
    traveled.push([path[i].lat, path[i].lng]);
  }
  traveled.push(bestProj);

  const remaining: [number, number][] = [bestProj];
  for (let i = bestSegIdx + 1; i < path.length; i += 1) {
    remaining.push([path[i].lat, path[i].lng]);
  }

  return { traveled, remaining };
}

function hazardGlyph(category: string): string {
  switch (category) {
    case "fog_advisory":
      return "≈";
    case "traffic_slowing":
      return "↘";
    case "possible_queue":
    case "potential_cluster":
      return "!";
    case "camera_unavailable":
      return "?";
    default:
      return "!";
  }
}

function safeStopGlyph(cat: SafeStop["category"]): string {
  switch (cat) {
    case "fuel":
      return "F";
    case "hospital":
      return "H";
    case "police":
      return "P+";
    case "rest_area":
      return "R";
    case "parking":
      return "P";
  }
}

export default function DriverLiveMap({
  zones,
  segments,
  cameras,
  hazards,
  routePath = [],
  alternateRoutes = [],
  safeStops = [],
  vehiclePosition = null,
  vehicleHeadingDeg = 145,
  vehicleLabel,
  gpsAccuracyMeters = null,
  destination = null,
  destinationLabel,
  origin = null,
  isSimulated = true,
  isNavigating = false,
  onSelectAlternateRoute,
  onSelectSafeStop,
  onPickDestination,
  onSwitchToSchematic,
}: DriverLiveMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<LType.Map | null>(null);
  const leafletRef = useRef<typeof LType | null>(null);
  const tileLayerRef = useRef<LType.TileLayer | null>(null);

  const staticLayerRef = useRef<LType.LayerGroup | null>(null);
  const routeLayerRef = useRef<LType.LayerGroup | null>(null);
  const safeStopLayerRef = useRef<LType.LayerGroup | null>(null);
  const hazardLayerRef = useRef<LType.LayerGroup | null>(null);
  const vehicleLayerRef = useRef<LType.LayerGroup | null>(null);

  const [mapReady, setMapReady] = useState(false);
  const [tileStyle, setTileStyle] = useState<TileStyle>("osm");
  const [showCorridorOverlay, setShowCorridorOverlay] = useState(true);
  const [showOpposite, setShowOpposite] = useState(true);
  const [followVehicle, setFollowVehicle] = useState(false);
  const [pickMode, setPickMode] = useState(false);

  const pickModeRef = useRef(pickMode);
  const onPickRef = useRef(onPickDestination);
  const onSelectAltRef = useRef(onSelectAlternateRoute);
  const onSelectStopRef = useRef(onSelectSafeStop);
  const lastFittedRouteKeyRef = useRef<string>("");
  const prevNavigatingRef = useRef(false);

  useEffect(() => {
    pickModeRef.current = pickMode;
  }, [pickMode]);

  useEffect(() => {
    onPickRef.current = onPickDestination;
  }, [onPickDestination]);

  useEffect(() => {
    onSelectAltRef.current = onSelectAlternateRoute;
  }, [onSelectAlternateRoute]);

  useEffect(() => {
    onSelectStopRef.current = onSelectSafeStop;
  }, [onSelectSafeStop]);

  const activeHazards = useMemo(
    () =>
      hazards.filter(
        (h) => h.status !== "resolved" && h.status !== "expired" && h.status !== "dismissed"
      ),
    [hazards]
  );

  const visibleSegments = useMemo(
    () =>
      showOpposite
        ? segments
        : segments.filter((s) => s.direction.toLowerCase() !== "northbound"),
    [segments, showOpposite]
  );

  // Initialize Leaflet map once (client-side only)
  useEffect(() => {
    let cancelled = false;

    async function init() {
      const L = (await import("leaflet")).default;
      if (cancelled || !containerRef.current || mapRef.current) return;

      leafletRef.current = L;

      const map = L.map(containerRef.current, {
        center: [27.87, 77.64],
        zoom: 11,
        zoomControl: false,
        attributionControl: true,
      });

      const cfg = TILE_CONFIG.osm;
      tileLayerRef.current = L.tileLayer(cfg.url, {
        attribution: cfg.attribution,
        maxZoom: cfg.maxZoom ?? 19,
      }).addTo(map);

      staticLayerRef.current = L.layerGroup().addTo(map);
      routeLayerRef.current = L.layerGroup().addTo(map);
      safeStopLayerRef.current = L.layerGroup().addTo(map);
      hazardLayerRef.current = L.layerGroup().addTo(map);
      vehicleLayerRef.current = L.layerGroup().addTo(map);

      map.on("dragstart", () => {
        setFollowVehicle(false);
      });

      map.on("click", (e: LType.LeafletMouseEvent) => {
        if (!pickModeRef.current || !onPickRef.current) return;
        setPickMode(false);
        onPickRef.current({ lat: e.latlng.lat, lng: e.latlng.lng });
      });

      mapRef.current = map;
      setMapReady(true);

      // Force accurate sizing once flex/grid layout settles
      setTimeout(() => {
        map.invalidateSize();
      }, 150);
    }

    void init();

    return () => {
      cancelled = true;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
      tileLayerRef.current = null;
      staticLayerRef.current = null;
      routeLayerRef.current = null;
      safeStopLayerRef.current = null;
      hazardLayerRef.current = null;
      vehicleLayerRef.current = null;
    };
  }, []);

  // Swap tile style without recreating the map
  useEffect(() => {
    const map = mapRef.current;
    const L = leafletRef.current;
    if (!mapReady || !map || !L) return;
    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }
    const cfg = TILE_CONFIG[tileStyle];
    tileLayerRef.current = L.tileLayer(cfg.url, {
      attribution: cfg.attribution,
      maxZoom: cfg.maxZoom ?? 19,
    }).addTo(map);
    tileLayerRef.current.bringToBack();
  }, [tileStyle, mapReady]);

  // Update cursor when pick-on-map mode is toggled
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    el.style.cursor = pickMode ? "crosshair" : "";
  }, [pickMode]);

  // Render NH-XX corridor zones, directed road segments, and camera markers
  useEffect(() => {
    const layer = staticLayerRef.current;
    const L = leafletRef.current;
    if (!mapReady || !layer || !L) return;

    layer.clearLayers();
    if (!showCorridorOverlay) return;

    for (const z of zones) {
      if (z.polygon.length < 3) continue;
      L.polygon(z.polygon, {
        color: tileStyle === "dark" || tileStyle === "sat" ? "#e5e7eb" : "#15120f",
        weight: 1.2,
        opacity: 0.35,
        dashArray: "5 5",
        fillColor: tileStyle === "dark" || tileStyle === "sat" ? "#ffffff" : "#15120f",
        fillOpacity: tileStyle === "dark" || tileStyle === "sat" ? 0.08 : 0.05,
      })
        .bindPopup(
          `<div style="font-size:12px"><strong>${escapeHtml(z.name)}</strong><br/><span>${escapeHtml(
            z.description || "Monitored corridor zone"
          )}</span></div>`
        )
        .addTo(layer);
    }

    for (const seg of visibleSegments) {
      if (seg.coordinates.length < 2) continue;
      const isNb = seg.direction.toLowerCase() === "northbound";
      L.polyline(seg.coordinates, {
        color:
          tileStyle === "dark" || tileStyle === "sat"
            ? isNb
              ? "#cbd5e1"
              : "#ffffff"
            : isNb
            ? "#6b645c"
            : "#15120f",
        weight: isNb ? 2.5 : 3.5,
        opacity: isNb ? 0.55 : 0.7,
        dashArray: isNb ? "6 6" : undefined,
      })
        .bindPopup(
          `<div style="font-size:12px"><strong>${escapeHtml(
            seg.name
          )}</strong><br/><span>Direction: ${escapeHtml(seg.direction)}</span>${
            seg.isSimulated ? `<br/><em style="color:#6b645c">Simulated corridor segment</em>` : ""
          }</div>`
        )
        .addTo(layer);
    }

    for (const cam of cameras) {
      const color =
        cam.connectionStatus === "stale"
          ? "#9ca3af"
          : cam.connectionStatus === "delayed" || cam.connectionStatus === "unreliable"
          ? "#d97706"
          : "#15120f";
      const icon = L.divIcon({
        className: "sygnal-cam-icon",
        html: `<div style="width:12px;height:12px;border-radius:9999px;background:${color};border:2px solid #fff;box-shadow:0 1px 6px rgba(0,0,0,0.4);"></div>`,
        iconSize: [12, 12],
        iconAnchor: [6, 6],
      });
      L.marker([cam.lat, cam.lng], { icon })
        .bindPopup(
          `<div style="font-size:12px;line-height:1.4"><strong>${escapeHtml(
            cam.name
          )}</strong><br/><span>${escapeHtml(cam.locationLabel)}</span><br/><span>Status: <b>${escapeHtml(
            cam.connectionStatus
          )}</b> · Fog: <b>${escapeHtml(cam.observationSummary.fogIndicator)}</b></span></div>`
        )
        .addTo(layer);
    }
  }, [mapReady, showCorridorOverlay, zones, visibleSegments, cameras, tileStyle]);

  // Render active route polyline (traveled vs remaining), origin dot, and destination pin
  useEffect(() => {
    const layer = routeLayerRef.current;
    const map = mapRef.current;
    const L = leafletRef.current;
    if (!mapReady || !layer || !map || !L) return;

    layer.clearLayers();

    // Alternate routes underneath primary route (clickable to switch!)
    alternateRoutes.forEach((alt, altIdx) => {
      if (alt.coordinates.length < 2) return;
      const altLine = L.polyline(alt.coordinates, {
        color: tileStyle === "dark" || tileStyle === "sat" ? "#e5e7eb" : "#524c45",
        weight: 5,
        opacity: 0.6,
        dashArray: "8 7",
        lineCap: "round",
        lineJoin: "round",
      }).addTo(layer);

      const kmLabel =
        typeof alt.distanceMeters === "number"
          ? `${(alt.distanceMeters / 1000).toFixed(1)} km`
          : "";
      const minLabel =
        typeof alt.durationSeconds === "number"
          ? `${Math.max(1, Math.round(alt.durationSeconds / 60))} min`
          : "";
      altLine.bindTooltip(`Alt route ${altIdx + 2}: ${minLabel} ${kmLabel}`.trim(), {
        sticky: true,
      });
      altLine.on("click", () => {
        onSelectAltRef.current?.(altIdx);
      });
    });

    if (routePath.length >= 2) {
      const { traveled, remaining } = vehiclePosition
        ? splitPolylineAtPoint(routePath, vehiclePosition)
        : {
            traveled: [] as [number, number][],
            remaining: routePath.map((p) => [p.lat, p.lng] as [number, number]),
          };

      // Subtle already-traveled trail ending precisely under the vehicle arrow
      if (traveled.length >= 2) {
        L.polyline(traveled, {
          color: "#6b645c",
          weight: 5,
          opacity: 0.5,
          lineCap: "round",
          lineJoin: "round",
        }).addTo(layer);
      }

      // Active remaining route starting precisely under the vehicle arrow
      if (remaining.length >= 2) {
        L.polyline(remaining, {
          color: tileStyle === "dark" ? "#0b0a09" : "#ffffff",
          weight: 10,
          opacity: 0.92,
          lineCap: "round",
          lineJoin: "round",
        }).addTo(layer);

        L.polyline(remaining, {
          color: "#e10600",
          weight: 5.5,
          opacity: 0.95,
          lineCap: "round",
          lineJoin: "round",
        }).addTo(layer);
      }
    }

    const startPt = origin ?? (routePath.length > 0 ? routePath[0] : null);
    if (startPt) {
      L.circleMarker([startPt.lat, startPt.lng], {
        radius: 6,
        color: "#ffffff",
        weight: 2.5,
        fillColor: "#15120f",
        fillOpacity: 1,
      })
        .bindPopup(`<div style="font-size:12px"><strong>Start</strong></div>`)
        .addTo(layer);
    }

    if (destination) {
      const pinIcon = L.divIcon({
        className: "sygnal-dest-pin",
        html: `<div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-100%);">
          <div style="width:26px;height:26px;border-radius:9999px;background:#e10600;border:3px solid #fff;box-shadow:0 4px 12px rgba(225,6,0,0.45);display:flex;align-items:center;justify-content:center;color:#fff;font-size:11px;font-weight:900;">B</div>
          <div style="width:0;height:0;border-left:5px solid transparent;border-right:5px solid transparent;border-top:7px solid #e10600;margin-top:-1px;"></div>
        </div>`,
        iconSize: [0, 0],
        iconAnchor: [0, 0],
      });
      L.marker([destination.lat, destination.lng], { icon: pinIcon, zIndexOffset: 700 })
        .bindPopup(
          `<div style="font-size:12px"><strong>Destination</strong><br/>${escapeHtml(
            destinationLabel ?? `${destination.lat.toFixed(4)}, ${destination.lng.toFixed(4)}`
          )}</div>`
        )
        .addTo(layer);
    }

    // Auto-fit once whenever a brand-new route is loaded
    if (routePath.length >= 2 && !isNavigating) {
      const first = routePath[0];
      const last = routePath[routePath.length - 1];
      const key = `${first.lat.toFixed(4)},${first.lng.toFixed(4)}->${last.lat.toFixed(4)},${last.lng.toFixed(4)}:${routePath.length}`;
      if (key !== lastFittedRouteKeyRef.current) {
        lastFittedRouteKeyRef.current = key;
        const bounds = L.latLngBounds(routePath.map((p) => [p.lat, p.lng] as [number, number]));
        map.fitBounds(bounds, {
          paddingTopLeft: [80, 120],
          paddingBottomRight: [80, 80],
          maxZoom: 15,
        });
      }
    }
  }, [mapReady, routePath, alternateRoutes, origin, destination, destinationLabel, vehiclePosition, tileStyle, isNavigating]);

  // Render nearby safe pull-over stop markers
  useEffect(() => {
    const layer = safeStopLayerRef.current;
    const L = leafletRef.current;
    if (!mapReady || !layer || !L) return;

    layer.clearLayers();
    for (const stop of safeStops) {
      const icon = L.divIcon({
        className: "sygnal-safe-stop-pin",
        html: `<div style="width:24px;height:24px;border-radius:7px;background:#15120f;border:2px solid #ffffff;box-shadow:0 2px 8px rgba(0,0,0,0.35);color:#ffffff;font-size:10px;font-weight:800;display:flex;align-items:center;justify-content:center;">${safeStopGlyph(
          stop.category
        )}</div>`,
        iconSize: [24, 24],
        iconAnchor: [12, 12],
      });
      const marker = L.marker([stop.lat, stop.lng], { icon, zIndexOffset: 650 }).addTo(layer);
      const km = (stop.distanceMeters / 1000).toFixed(1);
      marker.bindPopup(
        `<div style="font-size:12px;line-height:1.4;max-width:210px">
          <div style="font-size:10px;font-weight:800;text-transform:uppercase;color:#15120f;">
            Safe Stop · ${escapeHtml(stop.category.replaceAll("_", " "))} ${
          stop.isSimulated ? "(DEMO)" : "(LIVE)"
        }
          </div>
          <div style="font-weight:700;margin-top:2px;">${escapeHtml(stop.name)}</div>
          <div style="font-size:10px;color:#6b645c;">${escapeHtml(stop.subtitle)} · ${km} km away</div>
        </div>`
      );
      marker.on("dblclick", () => {
        onSelectStopRef.current?.(stop);
      });
    }
  }, [mapReady, safeStops]);

  // Render active hazard markers
  useEffect(() => {
    const layer = hazardLayerRef.current;
    const L = leafletRef.current;
    if (!mapReady || !layer || !L) return;

    layer.clearLayers();

    for (const h of activeHazards) {
      const rejected = Boolean(h.rejectionReason);
      const bg = rejected ? "#6b645c" : "#e10600";
      const pulse = rejected
        ? ""
        : `<span style="position:absolute;inset:-6px;border-radius:9999px;border:2px solid #e10600;opacity:0.55;animation:sygnal-pulse 1.8s ease-out infinite;"></span>`;
      const icon = L.divIcon({
        className: "sygnal-hazard-pin",
        html: `<div style="position:relative;width:28px;height:28px;display:flex;align-items:center;justify-content:center;">
          ${pulse}
          <div style="position:relative;width:26px;height:26px;border-radius:9999px;background:${bg};border:2.5px solid #fff;box-shadow:0 3px 10px rgba(0,0,0,0.35);color:#fff;font-size:13px;font-weight:900;display:flex;align-items:center;justify-content:center;">${hazardGlyph(
            h.hazardCategory
          )}</div>
        </div>`,
        iconSize: [28, 28],
        iconAnchor: [14, 14],
      });

      L.marker([h.lat, h.lng], { icon, zIndexOffset: rejected ? 400 : 800 })
        .bindPopup(
          `<div style="font-size:12px;line-height:1.4;max-width:240px">
            <div style="font-weight:800;color:${bg};text-transform:uppercase;font-size:10px;letter-spacing:0.05em;">
              ${escapeHtml(h.hazardCategory.replaceAll("_", " "))} · ${escapeHtml(h.direction)}
              ${rejected ? " (FILTERED)" : ""}
            </div>
            <div style="font-weight:700;margin-top:2px;">${escapeHtml(h.title)}</div>
            <div style="margin-top:3px;color:#4b4640;">${escapeHtml(
              rejected ? h.rejectionReason ?? "" : h.summary
            )}</div>
            <div style="margin-top:4px;font-size:10px;color:#6b645c;">
              Conf ${h.confidence.toFixed(2)} · ${escapeHtml(h.freshness.toUpperCase())} · ${
            h.isSimulated ? "SIM" : "LIVE"
          }
            </div>
          </div>`
        )
        .addTo(layer);
    }
  }, [mapReady, activeHazards]);

  // Render live rotating vehicle arrow + optional GPS accuracy ring + smart auto-follow
  useEffect(() => {
    const layer = vehicleLayerRef.current;
    const map = mapRef.current;
    const L = leafletRef.current;
    if (!mapReady || !layer || !map || !L) return;

    layer.clearLayers();
    if (!vehiclePosition) return;

    if (!isSimulated && typeof gpsAccuracyMeters === "number" && gpsAccuracyMeters > 5) {
      L.circle([vehiclePosition.lat, vehiclePosition.lng], {
        radius: Math.min(gpsAccuracyMeters, 250),
        color: "#e10600",
        weight: 1,
        opacity: 0.35,
        fillColor: "#e10600",
        fillOpacity: 0.1,
      }).addTo(layer);
    }

    const navArrow = L.divIcon({
      className: "sygnal-vehicle-arrow",
      html: `<div style="position:relative;width:40px;height:40px;display:flex;align-items:center;justify-content:center;">
        <div style="position:absolute;inset:2px;border-radius:9999px;background:rgba(21,18,15,0.18);"></div>
        <div style="transform:rotate(${Math.round(vehicleHeadingDeg)}deg);transition:transform 280ms ease;width:30px;height:30px;display:flex;align-items:center;justify-content:center;filter:drop-shadow(0 3px 6px rgba(0,0,0,0.4));">
          <svg width="28" height="28" viewBox="0 0 28 28" fill="none">
            <path d="M14 2L24 23L14 18.2L4 23L14 2Z" fill="#15120f" stroke="#ffffff" stroke-width="2.2" stroke-linejoin="round"/>
            <path d="M14 5.5L19.5 18L14 15.2L8.5 18L14 5.5Z" fill="#e10600"/>
          </svg>
        </div>
      </div>`,
      iconSize: [40, 40],
      iconAnchor: [20, 20],
    });

    const marker = L.marker([vehiclePosition.lat, vehiclePosition.lng], {
      icon: navArrow,
      zIndexOffset: 1000,
    }).addTo(layer);

    if (vehicleLabel) {
      marker.bindTooltip(escapeHtml(vehicleLabel), {
        direction: "top",
        offset: [0, -18],
        permanent: false,
      });
    }

    // Engage auto-follow only when active navigation or running demo starts
    if (isNavigating && !prevNavigatingRef.current) {
      setFollowVehicle(true);
      map.setView([vehiclePosition.lat, vehiclePosition.lng], Math.max(map.getZoom(), 14), {
        animate: true,
      });
    } else if (followVehicle && isNavigating) {
      map.setView([vehiclePosition.lat, vehiclePosition.lng], map.getZoom(), {
        animate: true,
        duration: 0.45,
      });
    }
    prevNavigatingRef.current = isNavigating;
  }, [
    mapReady,
    vehiclePosition,
    vehicleHeadingDeg,
    vehicleLabel,
    gpsAccuracyMeters,
    isSimulated,
    isNavigating,
    followVehicle,
  ]);

  function handleRecenter() {
    const map = mapRef.current;
    if (!map || !vehiclePosition) return;
    setFollowVehicle(true);
    map.setView([vehiclePosition.lat, vehiclePosition.lng], isNavigating ? 15 : 13, {
      animate: true,
    });
  }

  function handleFitRoute() {
    const map = mapRef.current;
    const L = leafletRef.current;
    if (!map || !L) return;
    setFollowVehicle(false);
    if (routePath.length >= 2) {
      const bounds = L.latLngBounds(routePath.map((p) => [p.lat, p.lng] as [number, number]));
      map.fitBounds(bounds, {
        paddingTopLeft: [80, 120],
        paddingBottomRight: [80, 80],
        maxZoom: 15,
      });
    } else if (vehiclePosition) {
      map.setView([vehiclePosition.lat, vehiclePosition.lng], 13, { animate: true });
    } else {
      map.setView([27.87, 77.64], 11, { animate: true });
    }
  }

  function handleZoom(delta: number) {
    const map = mapRef.current;
    if (!map) return;
    map.setZoom(map.getZoom() + delta);
  }

  return (
    <div className="relative flex flex-col flex-1 min-h-[520px] h-full rounded-2xl border border-[#15120f]/15 bg-white overflow-hidden shadow-[0_12px_36px_rgba(21,18,15,0.06)]">
      <style>{`
        @keyframes sygnal-pulse {
          0% { transform: scale(0.95); opacity: 0.85; }
          100% { transform: scale(1.75); opacity: 0; }
        }
        .leaflet-container {
          font-family: var(--font-sans), system-ui, sans-serif;
          background: #eae6df;
        }
        .leaflet-popup-content-wrapper {
          border-radius: 12px;
          box-shadow: 0 10px 28px rgba(21, 18, 15, 0.2);
        }
      `}</style>

      {/* Top Editorial Toolbar */}
      <div className="z-20 flex flex-wrap items-center justify-between gap-2 border-b border-[#15120f]/10 bg-[#f7f5f1] px-3 py-2 text-[11px]">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 font-bold uppercase tracking-wider text-[#15120f]">
            <span className="h-2 w-2 rounded-full bg-[#e10600]" />
            OpenStreetMap Live Map
          </span>
          <span className="hidden sm:inline rounded-full border border-[#15120f]/15 bg-white px-2 py-0.5 text-[10px] font-medium text-[#6b645c]">
            {isSimulated ? "SIM overlay · Free OSRM routing" : "GPS Live · Free OSRM routing"}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* Tile Style Switcher */}
          <div className="inline-flex rounded-full border border-[#15120f]/15 bg-white p-0.5">
            {(Object.keys(TILE_CONFIG) as TileStyle[]).map((style) => (
              <button
                key={style}
                type="button"
                onClick={() => setTileStyle(style)}
                className={`rounded-full px-2 py-0.5 text-[10px] font-semibold transition ${
                  tileStyle === style
                    ? "bg-[#15120f] text-white"
                    : "text-[#6b645c] hover:text-[#15120f]"
                }`}
              >
                {TILE_CONFIG[style].label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowCorridorOverlay((v) => !v)}
            className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold transition ${
              showCorridorOverlay
                ? "border-[#15120f]/25 bg-white text-[#15120f]"
                : "border-[#15120f]/10 bg-transparent text-[#6b645c]"
            }`}
          >
            {showCorridorOverlay ? "Corridor ON" : "Corridor OFF"}
          </button>

          {showCorridorOverlay && (
            <button
              type="button"
              onClick={() => setShowOpposite((v) => !v)}
              className="rounded-full border border-[#15120f]/15 bg-white px-2.5 py-0.5 text-[10px] font-semibold text-[#15120f] hover:border-[#15120f]"
            >
              {showOpposite ? "SB + NB" : "SB Only"}
            </button>
          )}

          {onPickDestination && (
            <button
              type="button"
              onClick={() => setPickMode((v) => !v)}
              className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold transition ${
                pickMode
                  ? "border-[#e10600] bg-[#e10600] text-white"
                  : "border-[#15120f]/15 bg-white text-[#15120f] hover:border-[#e10600]"
              }`}
              title="Click anywhere on the map to set your destination"
            >
              {pickMode ? "Tap map…" : "Pin Dest"}
            </button>
          )}

          {onSwitchToSchematic && (
            <button
              type="button"
              onClick={onSwitchToSchematic}
              className="rounded-full border border-[#15120f]/15 bg-white px-2.5 py-0.5 text-[10px] font-semibold text-[#6b645c] hover:border-[#15120f] hover:text-[#15120f]"
            >
              Schematic
            </button>
          )}
        </div>
      </div>

      {/* Interactive Leaflet Map Surface */}
      <div className="relative flex-1 min-h-[460px]">
        <div ref={containerRef} className="absolute inset-0 z-0" />

        {!mapReady && (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-[#f3efe8] text-xs font-medium text-[#6b645c]">
            Loading OpenStreetMap tiles...
          </div>
        )}

        {pickMode && (
          <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-[500] rounded-full bg-[#e10600] px-4 py-1.5 text-[11px] font-bold text-white shadow-lg">
            Click anywhere on the map to route there
          </div>
        )}

        {/* Right-side floating Google-Maps-style camera & zoom controls */}
        <div className="absolute right-3 top-3 z-[450] flex flex-col items-end gap-1.5">
          {vehiclePosition && (
            <button
              type="button"
              onClick={handleRecenter}
              className={`rounded-full border px-3 py-1.5 text-[10px] font-bold shadow-md transition ${
                followVehicle
                  ? "border-[#15120f] bg-[#15120f] text-white"
                  : "border-[#e10600] bg-white text-[#e10600] hover:bg-[#fff5f5]"
              }`}
              title="Re-center on vehicle"
            >
              {followVehicle ? "Following" : "Re-center"}
            </button>
          )}
          <button
            type="button"
            onClick={handleFitRoute}
            className="rounded-full border border-[#15120f]/20 bg-white/95 px-3 py-1.5 text-[10px] font-bold text-[#15120f] shadow-md hover:border-[#15120f]"
            title="Show full route overview"
          >
            Overview
          </button>
          <div className="mt-1 flex flex-col overflow-hidden rounded-full border border-[#15120f]/20 bg-white/95 shadow-md">
            <button
              type="button"
              onClick={() => handleZoom(1)}
              aria-label="Zoom in"
              className="flex h-8 w-8 items-center justify-center text-sm font-bold text-[#15120f] hover:bg-[#f7f5f1] border-b border-[#15120f]/10"
            >
              +
            </button>
            <button
              type="button"
              onClick={() => handleZoom(-1)}
              aria-label="Zoom out"
              className="flex h-8 w-8 items-center justify-center text-sm font-bold text-[#15120f] hover:bg-[#f7f5f1]"
            >
              −
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
