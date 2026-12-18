import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/ahead/auth";
import { canAccessControlRoom } from "@/lib/ahead/scope";
import type { MapSearchResult } from "@/lib/ahead/map-provider";

export async function GET(request: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  if (!canAccessControlRoom(session.role)) {
    return NextResponse.json({ error: "Access denied." }, { status: 403 });
  }

  const url = new URL(request.url);
  const q = url.searchParams.get("q")?.trim() || "";
  if (q.length < 2) {
    return NextResponse.json({ results: [], providerUsed: "none" });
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

  // Fallback: OpenStreetMap Nominatim restricted to India
  try {
    const nomUrl = `https://nominatim.openstreetmap.org/search?format=json&countrycodes=in&limit=6&q=${encodeURIComponent(
      q
    )}`;
    const res = await fetch(nomUrl, {
      headers: { "User-Agent": "AHEAD-Highway-Monitor/1.0" },
      cache: "no-store",
    });
    if (!res.ok) {
      return NextResponse.json({
        results: [],
        providerUsed: "unavailable",
        warning: "Location search service is temporarily unavailable.",
      });
    }
    const rows = (await res.json()) as Array<{
      place_id: number;
      display_name: string;
      lat: string;
      lon: string;
    }>;
    const results: MapSearchResult[] = rows.map((r) => {
      const parts = r.display_name.split(",");
      return {
        id: String(r.place_id),
        label: parts[0]?.trim() || r.display_name,
        sublabel: parts.slice(1, 4).join(",").trim(),
        lat: Number(r.lat),
        lng: Number(r.lon),
        provider: "nominatim_osm",
      };
    });
    return NextResponse.json({
      results,
      providerUsed: "nominatim_osm",
    });
  } catch {
    return NextResponse.json({
      results: [],
      providerUsed: "unavailable",
      warning: "Location search failed.",
    });
  }
}
