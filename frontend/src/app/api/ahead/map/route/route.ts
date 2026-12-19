import { NextResponse } from "next/server";
import type { MapRouteResult, RouteStep } from "@/lib/ahead/map-provider";
import { matchPointToDirectedSegment } from "@/lib/ahead/route-matching";
import {
  findCorridorGraphPath,
  withOppositeCarriagewaySegments,
} from "@/lib/ahead/topology";
import type { RoadSegment } from "@/lib/ahead/types";

function decodePolyline6(encoded: string): [number, number][] {
  const coords: [number, number][] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;
  while (index < encoded.length) {
    let shift = 0;
    let result = 0;
    let b: number;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    lat += result & 1 ? ~(result >> 1) : result >> 1;

    shift = 0;
    result = 0;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    lng += result & 1 ? ~(result >> 1) : result >> 1;

    coords.push([lat / 1e5, lng / 1e5]);
  }
  return coords;
}

interface OsrmStep {
  distance?: number;
  duration?: number;
  name?: string;
  ref?: string;
  maneuver?: {
    type?: string;
    modifier?: string;
    exit?: number;
    location?: [number, number]; // [lng, lat]
  };
}

function ordinal(n: number): string {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
}

function formatModifier(modifier?: string | null): string {
  if (!modifier) return "";
  return modifier.toLowerCase();
}

function formatOsrmInstruction(step: OsrmStep): string {
  const type = step.maneuver?.type ?? "continue";
  const modifier = formatModifier(step.maneuver?.modifier);
  const road = (step.name || step.ref || "").trim();
  const onto = road ? ` onto ${road}` : "";

  switch (type) {
    case "depart":
      if (modifier) {
        return road ? `Head ${modifier} on ${road}` : `Head ${modifier}`;
      }
      return road ? `Depart on ${road}` : "Start driving";
    case "arrive":
      return modifier ? `Arrive at your destination on the ${modifier}` : "Arrive at your destination";
    case "turn":
      return modifier ? `Turn ${modifier}${onto}` : `Turn${onto}`;
    case "new name":
      return road ? `Continue onto ${road}` : "Continue straight";
    case "continue":
      if (modifier && modifier !== "straight") return `Continue ${modifier}${onto}`;
      return road ? `Continue on ${road}` : "Continue straight";
    case "merge":
      return modifier ? `Merge ${modifier}${onto}` : `Merge${onto}`;
    case "on ramp":
      return modifier ? `Take the ${modifier} ramp${onto}` : `Take the ramp${onto}`;
    case "off ramp":
      return modifier ? `Take the ${modifier} exit${onto}` : `Take the exit${onto}`;
    case "fork":
      return modifier ? `Keep ${modifier} at the fork${onto}` : `Continue at the fork${onto}`;
    case "end of road":
      return modifier ? `At the end of the road, turn ${modifier}${onto}` : `At the end of the road, turn${onto}`;
    case "roundabout":
    case "rotary": {
      const exit = step.maneuver?.exit;
      if (typeof exit === "number" && exit > 0) {
        return `At the roundabout, take the ${ordinal(exit)} exit${onto}`;
      }
      return `Enter the roundabout${onto}`;
    }
    case "roundabout turn":
      return modifier ? `At the roundabout, turn ${modifier}${onto}` : `Exit the roundabout${onto}`;
    case "exit roundabout":
    case "exit rotary":
      return `Exit the roundabout${onto}`;
    case "notification":
      return road ? `Continue on ${road}` : "Continue ahead";
    default:
      return modifier ? `Proceed ${modifier}${onto}` : road ? `Continue on ${road}` : "Continue ahead";
  }
}

function buildOsrmSteps(legs: Array<{ steps?: OsrmStep[] }> | undefined): RouteStep[] {
  const raw: OsrmStep[] = [];
  for (const leg of legs ?? []) {
    for (const s of leg.steps ?? []) {
      raw.push(s);
    }
  }
  return raw
    .filter((s) => Array.isArray(s.maneuver?.location) && s.maneuver!.location!.length >= 2)
    .map((s, idx) => {
      const [lng, lat] = s.maneuver!.location!;
      return {
        index: idx,
        instruction: formatOsrmInstruction(s),
        roadName: (s.name || s.ref || "").trim() || "Unnamed road",
        maneuverType: s.maneuver?.type ?? "continue",
        modifier: s.maneuver?.modifier ?? null,
        distanceMeters: Math.round(s.distance ?? 0),
        durationSeconds: Math.round(s.duration ?? 0),
        location: [lat, lng] as [number, number],
      };
    });
}

function haversineMeters(a: [number, number], b: [number, number]): number {
  const R = 6371000;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b[0] - a[0]);
  const dLng = rad(b[1] - a[1]);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function buildCorridorSteps(
  segmentIds: string[],
  segments: RoadSegment[],
  destinationCoord: [number, number]
): RouteStep[] {
  const segMap = new Map(segments.map((s) => [s.id, s]));
  const steps: RouteStep[] = [];

  segmentIds.forEach((segId, idx) => {
    const seg = segMap.get(segId);
    if (!seg || seg.coordinates.length < 2) return;
    let dist = 0;
    for (let i = 1; i < seg.coordinates.length; i += 1) {
      dist += haversineMeters(seg.coordinates[i - 1], seg.coordinates[i]);
    }
    const startCoord = seg.coordinates[0];
    steps.push({
      index: idx,
      instruction:
        idx === 0
          ? `Head ${seg.direction.toLowerCase()} on ${seg.name}`
          : `Continue on ${seg.name}`,
      roadName: seg.name,
      maneuverType: idx === 0 ? "depart" : "continue",
      modifier: idx === 0 ? seg.direction.toLowerCase() : "straight",
      distanceMeters: Math.round(dist),
      durationSeconds: Math.round(dist / (65 / 3.6)),
      location: [startCoord[0], startCoord[1]],
    });
  });

  if (steps.length > 0) {
    steps.push({
      index: steps.length,
      instruction: "Arrive at corridor destination",
      roadName: "Destination",
      maneuverType: "arrive",
      modifier: null,
      distanceMeters: 0,
      durationSeconds: 0,
      location: destinationCoord,
    });
  }

  return steps;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const fromLat = Number(url.searchParams.get("fromLat"));
  const fromLng = Number(url.searchParams.get("fromLng"));
  const toLat = Number(url.searchParams.get("toLat"));
  const toLng = Number(url.searchParams.get("toLng"));

  if (
    !Number.isFinite(fromLat) ||
    !Number.isFinite(fromLng) ||
    !Number.isFinite(toLat) ||
    !Number.isFinite(toLng)
  ) {
    return NextResponse.json({ error: "Invalid origin/destination coordinates." }, { status: 400 });
  }

  // Prefer validated NH-XX corridor graph when both points match demo Southbound segments
  const preferCorridor = url.searchParams.get("preferCorridor") === "true";
  const segments = withOppositeCarriagewaySegments();
  const buildCorridorFallback = () => {
    const start = matchPointToDirectedSegment({
      lat: fromLat,
      lng: fromLng,
      declaredDirection: "Southbound",
      segments,
      maxDistanceMeters: 1500,
    });
    const end = matchPointToDirectedSegment({
      lat: toLat,
      lng: toLng,
      declaredDirection: "Southbound",
      segments,
      maxDistanceMeters: 1500,
    });
    if (start.segmentId && end.segmentId) {
      return findCorridorGraphPath(start.segmentId, end.segmentId, segments);
    }
    return null;
  };

  if (preferCorridor) {
    const graph = buildCorridorFallback();
    if (graph && graph.coordinates.length >= 2) {
      const steps = buildCorridorSteps(graph.segmentIds, segments, [toLat, toLng]);
      const altCoords: [number, number][] = graph.coordinates.map(([la, ln], i) => {
        // Offset interior points east slightly to represent a demo bypass option
        if (i === 0 || i === graph.coordinates.length - 1) return [la, ln];
        return [la, Number((ln - 0.022).toFixed(5))];
      });
      let altDist = 0;
      for (let i = 1; i < altCoords.length; i += 1) {
        altDist += haversineMeters(altCoords[i - 1], altCoords[i]);
      }
      const altRoute: MapRouteResult = {
        provider: "corridor_graph",
        distanceMeters: Math.round(altDist),
        durationSeconds: Math.round(altDist / (60 / 3.6)),
        coordinates: altCoords,
        steps: [
          {
            index: 0,
            instruction: "Take West Service Bypass to avoid fog basin (Demo)",
            roadName: "Demo Bypass Road",
            maneuverType: "turn",
            modifier: "slight right",
            distanceMeters: Math.round(altDist),
            durationSeconds: Math.round(altDist / (60 / 3.6)),
            location: altCoords[0],
          },
          {
            index: 1,
            instruction: "Rejoin NH-XX corridor near destination",
            roadName: "NH-XX Corridor",
            maneuverType: "arrive",
            modifier: null,
            distanceMeters: 0,
            durationSeconds: 0,
            location: altCoords[altCoords.length - 1],
          },
        ],
        warning: "Simulated alternate bypass route (demo preview).",
      };
      return NextResponse.json({
        route: {
          provider: "corridor_graph",
          distanceMeters: graph.distanceMeters,
          durationSeconds: Math.round(graph.distanceMeters / (65 / 3.6)),
          coordinates: graph.coordinates,
          steps,
          warning: "Simulated NH-XX corridor route computed from road_segments topology.",
        } satisfies MapRouteResult,
        alternatives: graph.coordinates.length >= 3 ? [altRoute] : [],
        routeProviderUsed: "nh-xx-corridor-graph",
        matchedSegmentIds: graph.segmentIds,
      });
    }
  }

  // 1. Try Mappls route_adv if REST key is configured & active
  const mapplsKey = process.env.MAPPLS_REST_API_KEY?.trim();
  if (mapplsKey) {
    try {
      const mUrl = `https://apis.mappls.com/advancedmaps/v1/${encodeURIComponent(
        mapplsKey
      )}/route_adv/driving/${fromLng},${fromLat};${toLng},${toLat}?geometries=polyline&steps=true`;
      const res = await fetch(mUrl, { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as {
          routes?: Array<{
            distance?: number;
            duration?: number;
            geometry?: string;
            legs?: Array<{ steps?: OsrmStep[] }>;
          }>;
        };
        const first = data.routes?.[0];
        if (first?.geometry) {
          const out: MapRouteResult = {
            provider: "mappls",
            distanceMeters: first.distance ?? null,
            durationSeconds: first.duration ?? null,
            coordinates: decodePolyline6(first.geometry),
            steps: buildOsrmSteps(first.legs),
          };
          return NextResponse.json({ route: out, routeProviderUsed: "mappls" });
        }
      }
    } catch {
      // Fall through to OSRM
    }
  }

  // 2. Free OSRM public driving router with full geometry, turn-by-turn steps & alternates
  try {
    const osrmUrl = `https://router.project-osrm.org/route/v1/driving/${fromLng},${fromLat};${toLng},${toLat}?overview=full&geometries=geojson&steps=true&alternatives=true`;
    const res = await fetch(osrmUrl, {
      cache: "no-store",
      headers: { "User-Agent": "SYGNAL-Driver-Nav/1.0" },
    });
    if (res.ok) {
      const data = (await res.json()) as {
        code?: string;
        routes?: Array<{
          distance?: number;
          duration?: number;
          geometry?: { coordinates?: [number, number][] };
          legs?: Array<{ steps?: OsrmStep[] }>;
        }>;
      };
      const allRoutes = (data.routes ?? []).filter(
        (rt) => (rt.geometry?.coordinates?.length ?? 0) >= 2
      );
      if (allRoutes.length > 0) {
        const mapped: MapRouteResult[] = allRoutes.slice(0, 3).map((rt) => ({
          provider: "osrm",
          distanceMeters: rt.distance ?? null,
          durationSeconds: rt.duration ?? null,
          coordinates: (rt.geometry?.coordinates ?? []).map(([lng, lat]) => [lat, lng]),
          steps: buildOsrmSteps(rt.legs),
          warning: null,
        }));
        return NextResponse.json({
          route: mapped[0],
          alternatives: mapped.slice(1),
          routeProviderUsed: "osrm",
        });
      }
    }
  } catch {
    // Fall through to corridor graph fallback
  }

  const graphFallback = buildCorridorFallback();
  if (graphFallback && graphFallback.coordinates.length >= 2) {
    const steps = buildCorridorSteps(graphFallback.segmentIds, segments, [toLat, toLng]);
    return NextResponse.json({
      route: {
        provider: "corridor_graph",
        distanceMeters: graphFallback.distanceMeters,
        durationSeconds: Math.round(graphFallback.distanceMeters / (65 / 3.6)),
        coordinates: graphFallback.coordinates,
        steps,
        warning:
          "External routing unavailable; routed along validated NH-XX road_segments topology.",
      } satisfies MapRouteResult,
      routeProviderUsed: "nh-xx-corridor-graph",
      matchedSegmentIds: graphFallback.segmentIds,
    });
  }

  const fallback: MapRouteResult = {
    provider: "straight_line_fallback",
    distanceMeters: Math.round(haversineMeters([fromLat, fromLng], [toLat, toLng])),
    durationSeconds: null,
    coordinates: [
      [fromLat, fromLng],
      [toLat, toLng],
    ],
    steps: [
      {
        index: 0,
        instruction: "Head toward destination (direct line fallback)",
        roadName: "Direct path",
        maneuverType: "depart",
        modifier: null,
        distanceMeters: Math.round(haversineMeters([fromLat, fromLng], [toLat, toLng])),
        durationSeconds: 0,
        location: [fromLat, fromLng],
      },
      {
        index: 1,
        instruction: "Arrive at destination",
        roadName: "Destination",
        maneuverType: "arrive",
        modifier: null,
        distanceMeters: 0,
        durationSeconds: 0,
        location: [toLat, toLng],
      },
    ],
    warning: "Routing service unavailable; showing direct line only.",
  };
  return NextResponse.json({ route: fallback, routeProviderUsed: "straight_line_fallback" });
}
