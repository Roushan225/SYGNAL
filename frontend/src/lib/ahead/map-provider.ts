export type MapProviderId = "mappls" | "leaflet_osm";

export interface MapSearchResult {
  id: string;
  label: string;
  sublabel: string;
  lat: number;
  lng: number;
  provider: "mappls" | "nominatim_osm";
}

export interface RouteStep {
  index: number;
  instruction: string;
  roadName: string;
  maneuverType: string;
  modifier: string | null;
  distanceMeters: number;
  durationSeconds: number;
  location: [number, number]; // [lat, lng] in WGS84
}

export interface RouteWeatherCheckpoint {
  label: string;
  lat: number;
  lng: number;
  distanceAheadMeters: number;
  observedAt: string | null;
  temperatureC: number | null;
  humidityPct: number | null;
  visibilityMeters: number | null;
  windSpeedKmh: number | null;
  precipitationMm: number | null;
  weatherCode: number | null;
  conditionLabel: string;
  fogDetected: boolean;
  severity: "none" | "advisory" | "warning" | "high";
  headline: string | null;
  recommendedAction: string | null;
}

export interface RouteWeatherSummary {
  source: "Open-Meteo (Live)";
  fetchedAt: string;
  cached: boolean;
  checkpoints: RouteWeatherCheckpoint[];
  worstCheckpoint: RouteWeatherCheckpoint | null;
  hasActiveAlert: boolean;
}

export type SafeStopCategory = "fuel" | "rest_area" | "parking" | "hospital" | "police";

export interface SafeStop {
  id: string;
  name: string;
  subtitle: string;
  category: SafeStopCategory;
  lat: number;
  lng: number;
  distanceMeters: number;
  isSimulated: boolean;
}

export interface SafeStopsResponse {
  source: "OpenStreetMap Nominatim (Live)" | "NH-XX Demo Safe Bays (Simulated)";
  isSimulated: boolean;
  fetchedAt: string;
  cached: boolean;
  stops: SafeStop[];
}

export interface MapRouteResult {
  provider: "mappls" | "osrm" | "corridor_graph" | "straight_line_fallback";
  distanceMeters: number | null;
  durationSeconds: number | null;
  coordinates: [number, number][]; // [lat, lng] in WGS84
  steps?: RouteStep[];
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
