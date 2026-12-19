import type { CameraConnectionStatus, FreshnessState } from "@/lib/ahead/types";

const istFormatter = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

export function formatIstTimestamp(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return "Invalid timestamp";
  }
  return `${istFormatter.format(date)} IST`;
}

export function getFreshnessFromStatus(status: CameraConnectionStatus): FreshnessState {
  switch (status) {
    case "online":
      return "Fresh";
    case "delayed":
      return "Delayed";
    case "stale":
      return "Stale";
    case "unreliable":
      return "Unreliable";
    case "offline":
      return "Offline";
  }
}

export function getFreshnessBadgeClasses(freshness: FreshnessState): string {
  switch (freshness) {
    case "Fresh":
      return "bg-emerald-50 text-emerald-800 border-emerald-200";
    case "Delayed":
      return "bg-sky-50 text-sky-800 border-sky-200";
    case "Stale":
      return "bg-amber-50 text-amber-800 border-amber-200";
    case "Unreliable":
      return "bg-orange-50 text-orange-800 border-orange-200";
    case "Offline":
      return "bg-slate-100 text-slate-700 border-slate-300";
  }
}

export function formatMovementLabel(
  movement: "fast" | "slowing" | "stationary" | "unknown"
): string {
  switch (movement) {
    case "fast":
      return "Approaching fast (relative)";
    case "slowing":
      return "Slowing traffic";
    case "stationary":
      return "Stationary cluster";
    case "unknown":
      return "Unknown / obscured";
  }
}

export function formatFogLabel(
  fog: "clear" | "haze" | "dense_fog" | "unknown"
): string {
  switch (fog) {
    case "clear":
      return "Clear visual";
    case "haze":
      return "Light haze indicator";
    case "dense_fog":
      return "Dense fog visual indicator";
    case "unknown":
      return "Unknown (feed degraded)";
  }
}
