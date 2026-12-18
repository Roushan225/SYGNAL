"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import {
  formatFogLabel,
  formatIstTimestamp,
  formatMovementLabel,
  getFreshnessBadgeClasses,
  getFreshnessFromStatus,
} from "@/lib/ahead/format";
import {
  DEFAULT_MAP_LAYERS,
  type MapLayerVisibility,
  type MapRouteResult,
  type MapSearchResult,
} from "@/lib/ahead/map-provider";
import type {
  Camera,
  OperationalAlert,
  RoadSegment,
  WeatherObservation,
  Zone,
} from "@/lib/ahead/types";

interface MapplsInstance {
  on?: (event: string, cb: (e?: unknown) => void) => void;
  addListener?: (event: string, cb: (e?: unknown) => void) => void;
  setCenter?: (center: [number, number] | { lat: number; lng: number }) => void;
  setZoom?: (zoom: number) => void;
  remove?: () => void;
}

interface MapplsOverlay {
  addListener?: (ev: string, cb: () => void) => void;
  on?: (ev: string, cb: () => void) => void;
  remove?: () => void;
  setMap?: (map: unknown) => void;
}

interface MapplsNamespace {
  Map: new (
    id: string | HTMLElement,
    opts: Record<string, unknown>
  ) => MapplsInstance;
  Marker: new (opts: Record<string, unknown>) => MapplsOverlay;
  Polygon: new (opts: Record<string, unknown>) => MapplsOverlay;
  Polyline: new (opts: Record<string, unknown>) => MapplsOverlay;
  remove?: (opts: { map: MapplsInstance; layer: unknown }) => void;
}

function removeMapOverlay(
  mappls: MapplsNamespace | undefined,
  map: MapplsInstance | null,
  overlay: MapplsOverlay
) {
  try {
    overlay.setMap?.(null);
  } catch {
    // ignore
  }
  try {
    overlay.remove?.();
  } catch {
    // ignore
  }
  if (mappls?.remove && map) {
    try {
      mappls.remove({ map, layer: overlay });
    } catch {
      // ignore
    }
  }
}

let mapplsLoaderPromise: Promise<MapplsNamespace> | null = null;

export function loadMapplsSdk(accessToken: string): Promise<MapplsNamespace> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Mappls SDK requires a browser environment."));
  }
  const win = window as unknown as { mappls?: MapplsNamespace };
  if (win.mappls?.Map) {
    return Promise.resolve(win.mappls);
  }
  if (mapplsLoaderPromise) {
    return mapplsLoaderPromise;
  }

  mapplsLoaderPromise = new Promise<MapplsNamespace>((resolve, reject) => {
    const pollForMappls = () => {
      let attempts = 0;
      const tick = () => {
        if (win.mappls?.Map) {
          resolve(win.mappls);
          return;
        }
        attempts += 1;
        if (attempts >= 200) {
          mapplsLoaderPromise = null;
          reject(new Error("Mappls SDK timed out waiting for mappls.Map."));
          return;
        }
        setTimeout(tick, 50);
      };
      tick();
    };

    const existing = document.querySelector(
      'script[src*="sdk.mappls.com/map/sdk/web"]'
    ) as HTMLScriptElement | null;
    if (existing) {
      pollForMappls();
      return;
    }

    const script = document.createElement("script");
    script.src = `https://sdk.mappls.com/map/sdk/web?v=3.0&access_token=${encodeURIComponent(
      accessToken
    )}`;
    script.async = true;
    script.onload = pollForMappls;
    script.onerror = () => {
      mapplsLoaderPromise = null;
      reject(new Error("Failed to load Mappls Web Maps JS SDK."));
    };
    document.head.appendChild(script);
  });

  return mapplsLoaderPromise;
}

interface HighwayMapProps {
  zones: Zone[];
  segments: RoadSegment[];
  cameras: Camera[];
  alerts: OperationalAlert[];
  selectedZoneId?: string;
  onSelectZone?: (zoneId: string) => void;
  drawingMode?: boolean;
  drawnPoints?: [number, number][];
  onAddDrawPoint?: (pt: [number, number]) => void;
}

type SelectedItem =
  | { type: "camera"; item: Camera }
  | { type: "alert"; item: OperationalAlert }
  | null;

const SIMULATED_RESPONDERS = [
  {
    id: "unit-p04",
    name: "Patrol Unit P-04 (Simulated)",
    status: "Assigned -> Zone B",
    lat: 27.932,
    lng: 77.593,
  },
  {
    id: "unit-p07",
    name: "Patrol Unit P-07 (Simulated)",
    status: "En Route -> KM 30",
    lat: 27.795,
    lng: 77.698,
  },
];

function segmentColor(riskLevel: RoadSegment["riskLevel"]): string {
  switch (riskLevel) {
    case "high":
      return "#dc2626";
    case "elevated":
      return "#d97706";
    default:
      return "#2457d6";
  }
}

let mapMountCounter = 0;

export default function HighwayMap({
  zones,
  segments,
  cameras,
  alerts,
  selectedZoneId,
  onSelectZone,
  drawingMode = false,
  drawnPoints = [],
  onAddDrawPoint,
}: HighwayMapProps) {
  const _reactId = useId();
  void _reactId;
  const [mapDomId] = useState(() => `ahead-mappls-${++mapMountCounter}`);
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<MapplsInstance | null>(null);
  const mapLoadedRef = useRef(false);
  const overlaysRef = useRef<MapplsOverlay[]>([]);

  const [selected, setSelected] = useState<SelectedItem>(null);
  const [mapReady, setMapReady] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);
  const [layers, setLayers] = useState<MapLayerVisibility>(DEFAULT_MAP_LAYERS);
  const [legendOpen, setLegendOpen] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<MapSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchPin, setSearchPin] = useState<MapSearchResult | null>(null);

  const [weather, setWeather] = useState<WeatherObservation | null>(null);
  const [responderRoute, setResponderRoute] = useState<MapRouteResult | null>(null);

  const activeZoneId = selectedZoneId || zones[0]?.id;

  // Load live weather for active zone
  useEffect(() => {
    if (!activeZoneId) return;
    let active = true;
    fetch(`/api/ahead/weather/${encodeURIComponent(activeZoneId)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { weather?: WeatherObservation } | null) => {
        if (active && d?.weather) setWeather(d.weather);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [activeZoneId]);

  // Fetch responder route when toggled on
  useEffect(() => {
    if (!layers.responderRoute) return;
    const origin = SIMULATED_RESPONDERS[0];
    const target = alerts[0] ?? { lat: 27.898, lng: 77.619 };
    let active = true;
    fetch(
      `/api/ahead/map/route?fromLat=${origin.lat}&fromLng=${origin.lng}&toLat=${target.lat}&toLng=${target.lng}`
    )
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { route?: MapRouteResult } | null) => {
        if (active && d?.route) setResponderRoute(d.route);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [layers.responderRoute, alerts]);

  // Initialize Mappls Map once per component lifecycle with safe cleanup
  useEffect(() => {
    const token = process.env.NEXT_PUBLIC_MAPPLS_API_KEY?.trim();
    if (!token) {
      return;
    }
    let cancelled = false;
    mapLoadedRef.current = false;
    const center =
      zones.find((z) => z.id === activeZoneId)?.center ??
      zones[0]?.center ?? [27.865, 77.645];

    loadMapplsSdk(token)
      .then((mappls) => {
        if (cancelled) return;
        const initMap = (attempt: number) => {
          if (cancelled) return;
          const containerEl = mapContainerRef.current ?? document.getElementById(mapDomId);
          if (!containerEl) return;
          containerEl.innerHTML = "";

          try {
            const map = new mappls.Map(mapDomId, {
              center: [center[0], center[1]],
              zoom: zones.length === 1 ? 12 : 11,
              search: false,
              geolocation: false,
              traffic: false,
            });
            mapInstanceRef.current = map;

            const onLoaded = () => {
              if (!cancelled) {
                mapLoadedRef.current = true;
                setMapReady(true);
              }
            };
            if (map.on) {
              map.on("load", onLoaded);
            } else if (map.addListener) {
              map.addListener("load", onLoaded);
            } else {
              setTimeout(onLoaded, 350);
            }
            setTimeout(() => {
              if (!cancelled && !mapLoadedRef.current && mapInstanceRef.current) {
                mapLoadedRef.current = true;
                setMapReady(true);
              }
            }, 1200);
          } catch (err) {
            if (attempt < 2 && !cancelled) {
              setTimeout(() => initMap(attempt + 1), 250);
              return;
            }
            if (!cancelled) {
              setMapError(
                err instanceof Error ? err.message : "Mappls map creation failed."
              );
            }
          }
        };
        requestAnimationFrame(() => initMap(1));
      })
      .catch((err) => {
        if (!cancelled) {
          setMapError(
            err instanceof Error ? err.message : "Mappls SDK initialization failed."
          );
        }
      });

    return () => {
      cancelled = true;
      const win = window as unknown as { mappls?: MapplsNamespace };
      for (const o of overlaysRef.current) {
        removeMapOverlay(win.mappls, mapInstanceRef.current, o);
      }
      overlaysRef.current = [];
      const containerEl = mapContainerRef.current ?? document.getElementById(mapDomId);
      if (containerEl) {
        containerEl.innerHTML = "";
      }
      mapInstanceRef.current = null;
      mapLoadedRef.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapDomId]);

  // Handle map click for polygon drawing
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!mapReady || !map || !drawingMode || !onAddDrawPoint) return;

    const handler = (ev?: unknown) => {
      const e = ev as { lngLat?: { lat: number; lng: number }; latlng?: { lat: number; lng: number } };
      const coords = e?.lngLat ?? e?.latlng;
      if (coords && typeof coords.lat === "number" && typeof coords.lng === "number") {
        onAddDrawPoint([Number(coords.lat.toFixed(5)), Number(coords.lng.toFixed(5))]);
      }
    };

    if (map.on) {
      map.on("click", handler);
    } else if (map.addListener) {
      map.addListener("click", handler);
    }
  }, [mapReady, drawingMode, onAddDrawPoint]);

  // Render overlays (zones, segments, cameras, incidents, responders, routes, search pin)
  useEffect(() => {
    const map = mapInstanceRef.current;
    const win = window as unknown as { mappls?: MapplsNamespace };
    if (!mapReady || !mapLoadedRef.current || !map || !win.mappls) return;
    const mappls = win.mappls;

    for (const o of overlaysRef.current) {
      removeMapOverlay(mappls, map, o);
    }
    overlaysRef.current = [];

    // 1. Zone boundaries (outline-only for unselected zones so filter toggles never darken map)
    if (layers.zones) {
      for (const zone of zones) {
        if (zone.polygon && zone.polygon.length >= 3) {
          const isSel = zone.id === activeZoneId;
          const poly = new mappls.Polygon({
            map,
            paths: zone.polygon.map(([lat, lng]) => ({ lat, lng })),
            strokeColor: isSel ? "#2457d6" : "#475569",
            strokeOpacity: isSel ? 0.95 : 0.55,
            strokeWeight: isSel ? 2.5 : 1.5,
            fillColor: "#2457d6",
            fillOpacity: isSel ? 0.04 : 0,
          });
          if (onSelectZone) {
            if (poly.on) poly.on("click", () => onSelectZone(zone.id));
            else if (poly.addListener) poly.addListener("click", () => onSelectZone(zone.id));
          }
          overlaysRef.current.push(poly);
        }
      }
    }

    // 2. Road segments
    if (layers.segments) {
      for (const seg of segments) {
        const line = new mappls.Polyline({
          map,
          paths: seg.coordinates.map(([lat, lng]) => ({ lat, lng })),
          strokeColor: segmentColor(seg.riskLevel),
          strokeOpacity: 0.92,
          strokeWeight: seg.riskLevel === "high" ? 6 : 4,
        });
        overlaysRef.current.push(line);
      }
    }

    // 3. Camera markers (zone-wise color & label demarcation + health dot)
    if (layers.cameras) {
      for (const cam of cameras) {
        const freshness = getFreshnessFromStatus(cam.connectionStatus);
        const statusDot =
          freshness === "Fresh"
            ? "#10b981"
            : freshness === "Delayed"
            ? "#eab308"
            : freshness === "Stale"
            ? "#f97316"
            : freshness === "Unreliable"
            ? "#f97316"
            : "#dc2626";

        const zoneColor =
          cam.zoneId === "zone-a"
            ? "#2457d6"
            : cam.zoneId === "zone-b"
            ? "#0d9488"
            : cam.zoneId === "zone-c"
            ? "#7c3aed"
            : "#334155";
        const zonePrefix =
          cam.zoneId === "zone-a"
            ? "A"
            : cam.zoneId === "zone-b"
            ? "B"
            : cam.zoneId === "zone-c"
            ? "C"
            : "Z";
        const camNum = cam.id.replace("cam-", "");
        const kmTag = cam.locationLabel.split("·")[0]?.trim() || cam.id.toUpperCase();

        const marker = new mappls.Marker({
          map,
          position: { lat: cam.lat, lng: cam.lng },
          html: `<div title="${cam.name} · ${cam.zoneId.toUpperCase()} (${freshness})" style="position:relative;display:inline-flex;align-items:center;gap:4px;cursor:pointer;"><div style="position:relative;width:26px;height:26px;border-radius:9999px;background:${zoneColor};border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;color:#fff;font-size:10px;font-weight:700;">${zonePrefix}${camNum}<span style="position:absolute;top:-2px;right:-2px;width:8px;height:8px;border-radius:9999px;background:${statusDot};border:1.5px solid #fff;"></span></div><span style="background:rgba(255,255,255,0.92);color:#0b1d33;border:1px solid #cbd5e1;border-radius:4px;padding:1px 4px;font-size:9px;font-weight:700;white-space:nowrap;box-shadow:0 1px 2px rgba(0,0,0,.15);">${kmTag}</span></div>`,
        });
        const onClick = () => setSelected({ type: "camera", item: cam });
        if (marker.addListener) marker.addListener("click", onClick);
        else if (marker.on) marker.on("click", onClick);
        overlaysRef.current.push(marker);
      }
    }

    // 4. Weather observation marker at active zone centroid
    if (layers.weatherOverlay && weather && weather.centroid) {
      const wMarker = new mappls.Marker({
        map,
        position: { lat: weather.centroid[0], lng: weather.centroid[1] },
        html: `<div title="OpenWeather Observation" style="width:24px;height:24px;border-radius:6px;background:#0ea5e9;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center;color:#fff;font-size:11px;font-weight:700;">W</div>`,
      });
      overlaysRef.current.push(wMarker);
    }

    // 4. Incident markers
    if (layers.incidents) {
      for (const alert of alerts) {
        const marker = new mappls.Marker({
          map,
          position: { lat: alert.lat, lng: alert.lng },
          html: `<div title="${alert.title}" style="width:22px;height:22px;border-radius:9999px;background:${
            alert.severity === "high" ? "#dc2626" : "#f59e0b"
          };border:2px solid #7f1d1d;box-shadow:0 1px 4px rgba(0,0,0,.4);cursor:pointer;display:flex;align-items:center;justify-content:center;color:#fff;font-size:11px;font-weight:700;">!</div>`,
        });
        const onClick = () => setSelected({ type: "alert", item: alert });
        if (marker.addListener) marker.addListener("click", onClick);
        else if (marker.on) marker.on("click", onClick);
        overlaysRef.current.push(marker);
      }
    }

    // 5. Drawn custom polygon preview
    if (drawnPoints.length >= 3) {
      const draftPoly = new mappls.Polygon({
        map,
        paths: drawnPoints.map(([lat, lng]) => ({ lat, lng })),
        strokeColor: "#16a34a",
        strokeOpacity: 0.95,
        strokeWeight: 2.5,
        fillColor: "#16a34a",
        fillOpacity: 0.2,
      });
      overlaysRef.current.push(draftPoly);
    }

    // 8. Search pin
    if (searchPin) {
      const pin = new mappls.Marker({
        map,
        position: { lat: searchPin.lat, lng: searchPin.lng },
        html: `<div title="${searchPin.label}" style="width:20px;height:20px;border-radius:9999px;background:#fde047;border:2px solid #0b1d33;box-shadow:0 1px 4px rgba(0,0,0,.4);"></div>`,
      });
      overlaysRef.current.push(pin);
      map.setCenter?.({ lat: searchPin.lat, lng: searchPin.lng });
      map.setZoom?.(12);
    }
  }, [
    mapReady,
    zones,
    segments,
    cameras,
    alerts,
    layers,
    weather,
    responderRoute,
    searchPin,
    activeZoneId,
    onSelectZone,
    drawnPoints,
  ]);

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    if (searchQuery.trim().length < 2) return;
    setSearching(true);
    try {
      const res = await fetch(
        `/api/ahead/map/search?q=${encodeURIComponent(searchQuery.trim())}`
      );
      if (res.ok) {
        const data = (await res.json()) as { results?: MapSearchResult[] };
        setSearchResults(data.results ?? []);
      }
    } finally {
      setSearching(false);
    }
  }

  const toggleLayer = (key: keyof MapLayerVisibility) => {
    setLayers((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const tokenMissing = !process.env.NEXT_PUBLIC_MAPPLS_API_KEY?.trim();

  return (
    <div
      className={`rounded-xl border border-slate-200 bg-white overflow-hidden ${
        isFullscreen ? "fixed inset-4 z-50 flex flex-col shadow-2xl" : ""
      }`}
    >
      <div className="border-b border-slate-200 px-5 py-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[#0b1d33]">
              Mappls Highway Operations Map
            </h2>
            <p className="text-xs text-slate-500">
              Interactive Indian road map · Click cameras or incidents for live status &amp; segment details.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <form onSubmit={handleSearch} className="flex items-center gap-1.5">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search highway, city..."
                className="rounded-md border border-slate-300 px-3 py-1.5 text-xs text-[#0b1d33] w-48 focus:border-[#2457d6] focus:outline-none"
              />
              <button
                type="submit"
                disabled={searching}
                className="rounded-md bg-[#0b1d33] px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {searching ? "..." : "Search"}
              </button>
            </form>
            <button
              type="button"
              onClick={() => setLegendOpen((o) => !o)}
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-[#0b1d33] hover:bg-slate-50"
            >
              {legendOpen ? "Hide legend" : "Show legend"}
            </button>
            <button
              type="button"
              onClick={() => setIsFullscreen((f) => !f)}
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-[#0b1d33] hover:bg-slate-50"
            >
              {isFullscreen ? "Exit fullscreen" : "Fullscreen"}
            </button>
          </div>
        </div>

        {searchResults.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {searchResults.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => {
                  setSearchPin(r);
                  setSearchResults([]);
                }}
                className="rounded border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-[#0b1d33] hover:border-[#2457d6]"
              >
                {r.label} <span className="text-slate-400">({r.sublabel})</span>
              </button>
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          {(
            [
              ["zones", "Zones"],
              ["segments", "Road Segments"],
              ["cameras", "Cameras"],
              ["incidents", "Incidents"],
              ["weatherOverlay", "Weather Overlay"],
            ] as Array<[keyof MapLayerVisibility, string]>
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => toggleLayer(key)}
              className={`rounded-full border px-2.5 py-0.5 font-medium transition ${
                layers[key]
                  ? "border-[#2457d6] bg-blue-50 text-[#2457d6]"
                  : "border-slate-200 bg-white text-slate-500"
              }`}
            >
              {layers[key] ? "✓ " : ""}
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className={`grid lg:grid-cols-3 ${isFullscreen ? "flex-1 min-h-0" : ""}`}>
        <div
          className={`lg:col-span-2 relative bg-slate-100 ${
            isFullscreen ? "h-full min-h-[500px]" : "h-[540px]"
          }`}
        >
          {tokenMissing ? (
            <div className="absolute inset-0 z-10 flex items-center justify-center p-6 text-center text-xs text-red-700 bg-red-50">
              NEXT_PUBLIC_MAPPLS_API_KEY is not configured. Please add your Mappls access token in frontend/.env.local.
            </div>
          ) : mapError ? (
            <div className="absolute inset-0 z-10 flex items-center justify-center p-6 text-center text-xs text-red-700 bg-red-50">
              Mappls Map failed to load: {mapError}
            </div>
          ) : !mapReady ? (
            <div className="absolute inset-0 z-10 flex items-center justify-center text-xs text-slate-500">
              Loading Mappls Web Maps SDK v3.0...
            </div>
          ) : null}

          <div id={mapDomId} ref={mapContainerRef} className="h-full w-full" />

          {legendOpen && (
            <div className="absolute top-3 right-3 z-[400] rounded-lg border border-slate-200 bg-white/95 p-3 text-[11px] shadow-sm space-y-1.5 max-w-[200px]">
              <p className="font-semibold text-[#0b1d33] uppercase tracking-wide text-[10px]">
                Map Legend
              </p>
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-500 shrink-0" />
                <span>Normal camera / road</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-yellow-500 shrink-0" />
                <span>Moderate risk</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-orange-500 shrink-0" />
                <span>Elevated risk</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-red-600 shrink-0" />
                <span>Critical risk / Incident</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="h-4 w-4 rounded-full bg-[#2457d6] text-white text-[9px] font-bold inline-flex items-center justify-center shrink-0">
                  A
                </span>
                <span>Zone A cameras (A1–A3)</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="h-4 w-4 rounded-full bg-[#0d9488] text-white text-[9px] font-bold inline-flex items-center justify-center shrink-0">
                  B
                </span>
                <span>Zone B cameras (B4–B6)</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="h-4 w-4 rounded-full bg-[#7c3aed] text-white text-[9px] font-bold inline-flex items-center justify-center shrink-0">
                  C
                </span>
                <span>Zone C cameras (C7–C9)</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="h-4 w-4 rounded bg-sky-500 text-white text-[9px] font-bold inline-flex items-center justify-center shrink-0">
                  W
                </span>
                <span>Weather observation</span>
              </div>
            </div>
          )}

          {layers.weatherOverlay && weather && (
            <div className="absolute bottom-3 left-3 z-[400] rounded-lg border border-slate-200 bg-white/95 px-3 py-2 text-xs shadow-sm">
              <p className="font-semibold text-[#0b1d33]">
                OpenWeather ({weather.zoneId}):{" "}
                {weather.status === "ok"
                  ? `${weather.temperatureC ?? "—"}°C · ${weather.weatherDescription ?? ""}`
                  : weather.status}
              </p>
              {weather.status === "ok" && (
                <p className="text-[11px] text-slate-600">
                  Visibility: {weather.visibilityMeters ?? "—"} m · Humidity:{" "}
                  {weather.humidityPct ?? "—"}% · Wind: {weather.windSpeedMs ?? "—"} m/s
                </p>
              )}
            </div>
          )}
        </div>

        <div className="border-t lg:border-t-0 lg:border-l border-slate-200 p-5 bg-slate-50/60 flex flex-col justify-between gap-4">
          {selected === null ? (
            <div className="space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Corridor Flow (Upstream → Downstream)
              </p>
              <div className="space-y-2">
                {segments.map((seg) => (
                  <div
                    key={seg.id}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#0b1d33]">{seg.name}</span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                          seg.riskLevel === "high"
                            ? "bg-red-50 text-red-700"
                            : seg.riskLevel === "elevated"
                            ? "bg-amber-50 text-amber-700"
                            : "bg-blue-50 text-[#2457d6]"
                        }`}
                      >
                        {seg.riskLevel}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-500">
                      Upstream: {seg.upstreamSegmentIds.join(", ") || "Entry"} → Downstream:{" "}
                      {seg.downstreamSegmentIds.join(", ") || "Exit"}
                    </p>
                  </div>
                ))}
              </div>
              {layers.responderRoute && responderRoute && (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
                  <p className="font-semibold">Responder Route ({responderRoute.provider})</p>
                  <p>
                    {responderRoute.distanceMeters
                      ? `${(responderRoute.distanceMeters / 1000).toFixed(1)} km · ~${Math.round(
                          (responderRoute.durationSeconds ?? 0) / 60
                        )} min`
                      : responderRoute.warning}
                  </p>
                </div>
              )}
            </div>
          ) : selected.type === "camera" ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Selected Camera
                </span>
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  className="text-xs text-[#2457d6] hover:underline"
                >
                  Reset
                </button>
              </div>
              <h3 className="text-base font-semibold text-[#0b1d33]">
                {selected.item.name}
              </h3>
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`rounded border px-2 py-0.5 text-xs font-medium ${getFreshnessBadgeClasses(
                    getFreshnessFromStatus(selected.item.connectionStatus)
                  )}`}
                >
                  {getFreshnessFromStatus(selected.item.connectionStatus)}
                </span>
                <span className="rounded bg-slate-200/70 px-2 py-0.5 text-xs text-slate-700 capitalize">
                  {selected.item.sourceType.replace("_", " ")}
                </span>
              </div>
              <dl className="space-y-1.5 text-xs text-slate-600">
                <div>
                  <dt className="font-semibold text-[#0b1d33]">Movement:</dt>
                  <dd>{formatMovementLabel(selected.item.observationSummary.relativeMovement)}</dd>
                </div>
                <div>
                  <dt className="font-semibold text-[#0b1d33]">Visibility Indicator:</dt>
                  <dd>{formatFogLabel(selected.item.observationSummary.fogIndicator)}</dd>
                </div>
                <div>
                  <dt className="font-semibold text-[#0b1d33]">Last Updated (IST):</dt>
                  <dd>{formatIstTimestamp(selected.item.lastUpdatedAt)}</dd>
                </div>
                <div>
                  <dt className="font-semibold text-[#0b1d33]">Reliability:</dt>
                  <dd>{selected.item.reliabilityNote}</dd>
                </div>
              </dl>
              <Link
                href={`/dashboard/cameras/${selected.item.id}`}
                className="inline-flex w-full items-center justify-center rounded-md bg-[#2457d6] px-3 py-2 text-xs font-medium text-white hover:bg-[#1b44ab]"
              >
                Open Camera &amp; Video Analysis →
              </Link>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-red-700">
                  Incident / Alert Marker
                </span>
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  className="text-xs text-[#2457d6] hover:underline"
                >
                  Reset
                </button>
              </div>
              <h3 className="text-base font-semibold text-[#0b1d33]">
                {selected.item.title}
              </h3>
              <p className="text-xs leading-relaxed text-slate-600">
                {selected.item.summary}
              </p>
              <p className="text-xs text-slate-500">
                <strong>Status:</strong> {selected.item.status.replace("_", " ")} ·{" "}
                <strong>Reported:</strong> {formatIstTimestamp(selected.item.reportedAt)}
              </p>
              <Link
                href={`/dashboard/zones/${selected.item.zoneId}`}
                className="inline-flex w-full items-center justify-center rounded-md bg-[#0b1d33] px-3 py-2 text-xs font-medium text-white hover:bg-slate-800"
              >
                Open Zone Workspace →
              </Link>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
