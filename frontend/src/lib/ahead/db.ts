import { Pool, type QueryResult, type QueryResultRow } from "pg";

declare global {
  var __aheadPgPool: Pool | undefined;
}

function getCleanDatabaseUrl(): string {
  const raw = process.env.DATABASE_URL?.trim() ?? "";
  return raw.replace(/^["']|["']$/g, "");
}

export function isDatabaseConfigured(): boolean {
  return Boolean(getCleanDatabaseUrl());
}

export function getDbPool(): Pool {
  const connectionString = getCleanDatabaseUrl();
  if (!connectionString) {
    throw new Error(
      "DATABASE_URL is not configured. Add your Amazon RDS PostgreSQL connection string in frontend/.env.local."
    );
  }
  if (!globalThis.__aheadPgPool) {
    globalThis.__aheadPgPool = new Pool({
      connectionString,
      max: 10,
      idleTimeoutMillis: 60_000,
      connectionTimeoutMillis: 20_000,
      ssl:
        process.env.NODE_ENV === "production" ||
        connectionString.includes("rds.amazonaws.com") ||
        connectionString.includes("sslmode=require")
          ? { rejectUnauthorized: false }
          : undefined,
    });
  }
  return globalThis.__aheadPgPool;
}

export async function queryDb<T extends QueryResultRow = QueryResultRow>(
  sql: string,
  params: unknown[] = []
): Promise<QueryResult<T>> {
  const pool = getDbPool();
  return pool.query<T>(sql, params);
}

export async function checkDatabaseHealth(): Promise<{
  configured: boolean;
  connected: boolean;
  error: string | null;
}> {
  if (!isDatabaseConfigured()) {
    return {
      configured: false,
      connected: false,
      error: "DATABASE_URL is not configured.",
    };
  }
  try {
    await queryDb("SELECT 1 AS ok");
    return { configured: true, connected: true, error: null };
  } catch (err) {
    return {
      configured: true,
      connected: false,
      error:
        err instanceof Error
          ? err.message
          : "Failed to connect to Amazon RDS PostgreSQL.",
    };
  }
}
