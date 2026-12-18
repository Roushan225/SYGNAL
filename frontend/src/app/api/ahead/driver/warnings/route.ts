import { NextResponse } from "next/server";
import { getPublishedDriverWarnings } from "@/lib/ahead/repository";

export async function GET() {
  try {
    const warnings = await getPublishedDriverWarnings();
    return NextResponse.json({
      simulated: warnings.every((w) => w.isSimulated),
      warnings,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to load driver warnings.",
      },
      { status: 500 }
    );
  }
}
