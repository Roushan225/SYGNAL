import { Pool, type QueryResult, type QueryResultRow } from "pg";

declare global {
  var __aheadPgPool: Pool | undefined;
}

export function isDatabaseConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL?.trim());
}

export function getDbPool(): Pool {
  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) {
    throw new Error(
      "DATABASE_URL is not configured. Add your Amazon RDS PostgreSQL connection string in frontend/.env.local."
    );
  }
  if (!globalThis.__aheadPgPool) {
    globalThis.__aheadPgPool = new Pool({
      connectionString,
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
      ssl:
        process.env.NODE_ENV === "production" ||
        connectionString.includes("rds.amazonaws.com")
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
