import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/ahead/auth";
import type { MapRouteResult } from "@/lib/ahead/map-provider";
import { canAccessControlRoom } from "@/lib/ahead/scope";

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

export async function GET(request: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  if (!canAccessControlRoom(session.role)) {
    return NextResponse.json({ error: "Access denied." }, { status: 403 });
  }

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

  // 1. Try Mappls route_adv if REST key is configured & active
  const mapplsKey = process.env.MAPPLS_REST_API_KEY?.trim();
  if (mapplsKey) {
    try {
      const mUrl = `https://apis.mappls.com/advancedmaps/v1/${encodeURIComponent(
        mapplsKey
      )}/route_adv/driving/${fromLng},${fromLat};${toLng},${toLat}?geometries=polyline`;
      const res = await fetch(mUrl, { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as {
          routes?: Array<{
            distance?: number;
            duration?: number;
            geometry?: string;
          }>;
        };
        const first = data.routes?.[0];
        if (first?.geometry) {
          const out: MapRouteResult = {
            provider: "mappls",
            distanceMeters: first.distance ?? null,
            durationSeconds: first.duration ?? null,
            coordinates: decodePolyline6(first.geometry),
          };
          return NextResponse.json({ route: out });
        }
      }
    } catch {
      // Fall through to OSRM
    }
  }

  // 2. Fallback: OSRM public driving router
  try {
    const osrmUrl = `https://router.project-osrm.org/route/v1/driving/${fromLng},${fromLat};${toLng},${toLat}?overview=full&geometries=geojson`;
    const res = await fetch(osrmUrl, { cache: "no-store" });
    if (res.ok) {
      const data = (await res.json()) as {
        routes?: Array<{
          distance?: number;
          duration?: number;
          geometry?: { coordinates?: [number, number][] };
        }>;
      };
      const first = data.routes?.[0];
      const rawCoords = first?.geometry?.coordinates ?? [];
      if (rawCoords.length >= 2) {
        const out: MapRouteResult = {
          provider: "osrm",
          distanceMeters: first?.distance ?? null,
          durationSeconds: first?.duration ?? null,
          coordinates: rawCoords.map(([lng, lat]) => [lat, lng]),
          warning: "Mappls routing key inactive/unavailable; routed via OSRM fallback.",
        };
        return NextResponse.json({ route: out });
      }
    }
  } catch {
    // Fall through to straight line fallback
  }

  const fallback: MapRouteResult = {
    provider: "straight_line_fallback",
    distanceMeters: null,
    durationSeconds: null,
    coordinates: [
      [fromLat, fromLng],
      [toLat, toLng],
    ],
    warning: "Routing service unavailable; showing direct line only.",
  };
  return NextResponse.json({ route: fallback });
}
