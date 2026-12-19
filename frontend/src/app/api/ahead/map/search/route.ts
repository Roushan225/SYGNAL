import { NextResponse } from "next/server";
import type { MapSearchResult } from "@/lib/ahead/map-provider";
import { CORRIDOR_DEMO_WAYPOINTS } from "@/lib/ahead/topology";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const q = url.searchParams.get("q")?.trim() || "";
  const qLower = q.toLowerCase();

  const corridorResults: MapSearchResult[] = CORRIDOR_DEMO_WAYPOINTS.filter(
    (wp) =>
      q.length === 0 ||
      wp.label.toLowerCase().includes(qLower) ||
      wp.sublabel.toLowerCase().includes(qLower) ||
      wp.segmentId.toLowerCase().includes(qLower) ||
      `km ${wp.kmMarker}`.includes(qLower)
  ).map((wp) => ({
    id: wp.id,
    label: wp.label,
    sublabel: `${wp.sublabel} · Demo Corridor`,
    lat: wp.lat,
    lng: wp.lng,
    provider: "nominatim_osm",
  }));

  if (q.length < 2) {
    return NextResponse.json({
      results: corridorResults,
      providerUsed: "corridor_waypoints",
    });
  }

  const mapplsKey = process.env.MAPPLS_REST_API_KEY?.trim();
  if (mapplsKey) {
    try {
      const mUrl = `https://apis.mappls.com/advancedmaps/v1/${encodeURIComponent(
        mapplsKey
      )}/autocomplete?text=${encodeURIComponent(q)}`;
      const res = await fetch(mUrl, { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as {
          suggestedLocations?: Array<{
            eLoc?: string;
            placeName?: string;
            placeAddress?: string;
            latitude?: number;
            longitude?: number;
          }>;
        };
        const mapped: MapSearchResult[] = (data.suggestedLocations ?? [])
          .filter(
            (loc) =>
              typeof loc.latitude === "number" &&
              typeof loc.longitude === "number"
          )
          .slice(0, 6)
          .map((loc, i) => ({
            id: loc.eLoc || `mappls-${i}`,
            label: loc.placeName || q,
            sublabel: loc.placeAddress || "India",
            lat: loc.latitude!,
            lng: loc.longitude!,
            provider: "mappls",
          }));
        if (mapped.length > 0) {
          return NextResponse.json({ results: mapped, providerUsed: "mappls" });
        }
      }
    } catch {
      // Fall through to Nominatim OSM India search
    }
  }

  // Fallback: OpenStreetMap Nominatim restricted to India (free, no API key)
  try {
    const latParam = Number(url.searchParams.get("lat"));
    const lngParam = Number(url.searchParams.get("lng"));
    const viewboxClause =
      Number.isFinite(latParam) && Number.isFinite(lngParam)
        ? `&viewbox=${lngParam - 0.8},${latParam + 0.8},${lngParam + 0.8},${latParam - 0.8}&bounded=0`
        : "";
    const nomUrl = `https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=in&limit=6&addressdetails=0&q=${encodeURIComponent(
      q
    )}${viewboxClause}`;
    const res = await fetch(nomUrl, {
      headers: { "User-Agent": "SYGNAL-Highway-Monitor/1.0" },
      cache: "no-store",
    });
    if (!res.ok) {
      return NextResponse.json({
        results: corridorResults,
        providerUsed: corridorResults.length > 0 ? "corridor_waypoints" : "unavailable",
        warning:
          corridorResults.length > 0
            ? "External search unavailable; showing validated NH-XX corridor waypoints."
            : "Location search service is temporarily unavailable.",
      });
    }
    const rows = (await res.json()) as Array<{
      place_id: number;
      display_name: string;
      lat: string;
      lon: string;
    }>;
    const results: MapSearchResult[] = [
      ...corridorResults,
      ...rows.map((r) => {
        const parts = r.display_name.split(",");
        return {
          id: String(r.place_id),
          label: parts[0]?.trim() || r.display_name,
          sublabel: parts.slice(1, 4).join(",").trim(),
          lat: Number(r.lat),
          lng: Number(r.lon),
          provider: "nominatim_osm" as const,
        };
      }),
    ];
    return NextResponse.json({
      results: results.slice(0, 8),
      providerUsed: corridorResults.length > 0 ? "corridor_waypoints+nominatim_osm" : "nominatim_osm",
    });
  } catch {
    return NextResponse.json({
      results: corridorResults,
      providerUsed: corridorResults.length > 0 ? "corridor_waypoints" : "unavailable",
      warning:
        corridorResults.length > 0
          ? "External search unavailable; showing validated NH-XX corridor waypoints."
          : "Location search failed.",
    });
  }
}
