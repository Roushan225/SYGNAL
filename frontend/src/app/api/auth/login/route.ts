import { NextResponse } from "next/server";
import {
  authenticateDemoUser,
  createSessionToken,
  getDefaultRouteForRole,
  isDemoModeEnabled,
  SESSION_COOKIE_NAME,
} from "@/lib/ahead/auth";

export async function POST(request: Request) {
  let body: { email?: string; password?: string; demoQuickLogin?: boolean };
  try {
    body = (await request.json()) as {
      email?: string;
      password?: string;
      demoQuickLogin?: boolean;
    };
  } catch {
    return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
  }

  if (!isDemoModeEnabled()) {
    return NextResponse.json(
      { error: "Demo authentication is disabled in this environment." },
      { status: 403 }
    );
  }

  const email = typeof body.email === "string" ? body.email : "";
  const password = typeof body.password === "string" ? body.password : undefined;
  const demoQuickLogin = Boolean(body.demoQuickLogin);

  const user = authenticateDemoUser(email, password, demoQuickLogin);
  if (!user) {
    return NextResponse.json(
      { error: "Invalid credentials for demo account." },
      { status: 401 }
    );
  }

  const token = createSessionToken(user);
  const redirectTo = getDefaultRouteForRole(user.role, user.scope.zoneIds);

  const response = NextResponse.json({
    user,
    redirectTo,
  });

  const isHttps =
    request.headers.get("x-forwarded-proto") === "https" ||
    new URL(request.url).protocol === "https:";

  response.cookies.set({
    name: SESSION_COOKIE_NAME,
    value: token,
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production" && isHttps,
    maxAge: 60 * 60 * 12,
  });

  return response;
}
