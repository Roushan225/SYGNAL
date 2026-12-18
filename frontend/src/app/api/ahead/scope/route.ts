import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/ahead/auth";
import { canAccessControlRoom, getScopedDataForSession } from "@/lib/ahead/scope";

export async function GET() {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  if (!canAccessControlRoom(session.role)) {
    return NextResponse.json(
      { error: "Access denied. Control room scope is restricted to highway admins and zone operators." },
      { status: 403 }
    );
  }

  const data = getScopedDataForSession(session);
  return NextResponse.json({
    simulated: true,
    role: session.role,
    ...data,
  });
}
