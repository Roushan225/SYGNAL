import { NextResponse } from "next/server";
import { validateSimulationScenario } from "@/lib/ahead/route-matching";
import { SIMULATION_SCENARIOS } from "@/lib/ahead/scenarios";
import {
  withOppositeCarriagewaySegments,
  withOppositeDemoCameras,
} from "@/lib/ahead/topology";

export async function GET() {
  const segments = withOppositeCarriagewaySegments();
  const cameras = withOppositeDemoCameras();
  const scenarios = SIMULATION_SCENARIOS.map((s) => ({
    ...s,
    validation: validateSimulationScenario(s, segments, cameras),
  }));
  return NextResponse.json({ scenarios });
}
