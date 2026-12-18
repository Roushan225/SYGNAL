import { Suspense } from "react";
import DriverNavigationClient from "@/components/ahead/DriverNavigationClient";
import {
  getAllCameras,
  getAllSegments,
  getAllZones,
  getPublishedDriverWarnings,
} from "@/lib/ahead/repository";

async function DriverContent() {
  const [publishedWarnings, zones, segments, cameras] = await Promise.all([
    getPublishedDriverWarnings().catch(() => []),
    getAllZones().catch(() => []),
    getAllSegments().catch(() => []),
    getAllCameras().catch(() => []),
  ]);

  return (
    <DriverNavigationClient
      publishedWarnings={publishedWarnings}
      initialZones={zones}
      initialSegments={segments}
      initialCameras={cameras}
    />
  );
}

export default function DriverPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#061120] p-8 text-sm text-slate-300">
          Loading AHEAD Driver Navigation...
        </div>
      }
    >
      <DriverContent />
    </Suspense>
  );
}
