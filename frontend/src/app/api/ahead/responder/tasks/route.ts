import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/ahead/auth";
import { canAccessResponderSurface, getScopedResponderTasks } from "@/lib/ahead/scope";

export async function GET() {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  if (!canAccessResponderSurface(session.role)) {
    return NextResponse.json(
      { error: "Access denied. Responder tasks are restricted to field responders and highway admins." },
      { status: 403 }
    );
  }

  return NextResponse.json({
    simulated: true,
    tasks: getScopedResponderTasks(session),
  });
}
