export type MapProviderId = "mappls" | "leaflet_osm";

export interface MapSearchResult {
  id: string;
  label: string;
  sublabel: string;
  lat: number;
  lng: number;
  provider: "mappls" | "nominatim_osm";
}

export interface MapRouteResult {
  provider: "mappls" | "osrm" | "straight_line_fallback";
  distanceMeters: number | null;
  durationSeconds: number | null;
  coordinates: [number, number][]; // [lat, lng] in WGS84
  warning?: string | null;
}

export interface MapLayerVisibility {
  zones: boolean;
  segments: boolean;
  cameras: boolean;
  incidents: boolean;
  responders: boolean;
  weatherOverlay: boolean;
  riskHeatmap: boolean;
  responderRoute: boolean;
}

export const DEFAULT_MAP_LAYERS: MapLayerVisibility = {
  zones: true,
  segments: true,
  cameras: true,
  incidents: true,
  responders: true,
  weatherOverlay: true,
  riskHeatmap: true,
  responderRoute: false,
};
