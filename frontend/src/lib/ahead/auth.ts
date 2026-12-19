import crypto from "node:crypto";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { DEMO_USERS } from "@/data/ahead-seed";
import type { SessionPayload, UserAccount, UserRole } from "@/lib/ahead/types";

export const SESSION_COOKIE_NAME = "ahead_session";
const SESSION_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours

function getSessionSecret(): string {
  const configured = process.env.AHEAD_SESSION_SECRET;
  if (configured && configured.length >= 16) {
    return configured;
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("AHEAD_SESSION_SECRET must be set in production.");
  }
  return "ahead-dev-only-session-secret-do-not-use-in-prod";
}

function toBase64Url(input: string): string {
  return Buffer.from(input, "utf8").toString("base64url");
}

function fromBase64Url(input: string): string {
  return Buffer.from(input, "base64url").toString("utf8");
}

function sign(data: string): string {
  return crypto
    .createHmac("sha256", getSessionSecret())
    .update(data)
    .digest("base64url");
}

export function createSessionToken(user: UserAccount): string {
  const now = Date.now();
  const payload: SessionPayload = {
    userId: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    scope: user.scope,
    issuedAt: now,
    expiresAt: now + SESSION_TTL_MS,
  };
  const encoded = toBase64Url(JSON.stringify(payload));
  const signature = sign(encoded);
  return `${encoded}.${signature}`;
}

export function verifySessionToken(
  token: string | undefined,
  nowMs?: number
): SessionPayload | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, providedSig] = parts;
  if (!encoded || !providedSig) return null;

  const expectedSig = sign(encoded);
  const providedBuf = Buffer.from(providedSig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (
    providedBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(providedBuf, expectedBuf)
  ) {
    return null;
  }

  try {
    const parsed = JSON.parse(fromBase64Url(encoded)) as SessionPayload;
    if (!parsed.userId || !parsed.role || !parsed.expiresAt) return null;
    const currentTime = nowMs ?? Date.now();
    if (currentTime > parsed.expiresAt) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function getServerSession(): Promise<SessionPayload | null> {
  await connection();
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return verifySessionToken(token, Date.now());
}

export function isDemoModeEnabled(): boolean {
  return process.env.NODE_ENV !== "production" || process.env.NEXT_PUBLIC_AHEAD_DEMO_MODE === "true";
}

export function authenticateDemoUser(
  email: string,
  password?: string,
  demoQuickLogin?: boolean
): UserAccount | null {
  if (!isDemoModeEnabled()) {
    return null;
  }
  const normalized = email.trim().toLowerCase();
  const match = DEMO_USERS.find((u) => u.email.toLowerCase() === normalized);
  if (!match) return null;

  if (!demoQuickLogin && password !== match.demoPassword) {
    return null;
  }

  const { demoPassword: _ignored, ...safeUser } = match;
  void _ignored;
  return safeUser;
}

export function getDefaultRouteForRole(role: UserRole, zoneIds: string[]): string {
  switch (role) {
    case "highway_admin":
      return "/dashboard";
    case "zone_operator":
      return zoneIds[0] ? `/dashboard/map?zoneId=${zoneIds[0]}` : "/dashboard/map";
    case "field_responder":
      return "/responder";
    case "driver":
      return "/driver";
  }
}
