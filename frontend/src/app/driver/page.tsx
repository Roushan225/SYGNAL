import { connection } from "next/server";
import { Suspense } from "react";
import DriverNavigationClient from "@/components/ahead/DriverNavigationClient";
import {
  getAllCameras,
  getAllSegments,
  getAllZones,
  getPublishedDriverWarnings,
} from "@/lib/ahead/repository";

async function DriverContent() {
  await connection(); // live data, so never built ahead of time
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
        <div className="min-h-screen bg-[#f7f5f1] p-8 text-sm font-medium text-[#15120f]">
          Loading SYGNAL Driver Navigation...
        </div>
      }
    >
      <DriverContent />
    </Suspense>
  );
}
