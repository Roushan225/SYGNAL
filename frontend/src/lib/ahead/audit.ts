import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import type { AuditEventRecord, DataSourceLabel } from "@/lib/ahead/types";
import { STORAGE_ROOT } from "@/lib/ahead/video-storage";

const AUDIT_FILE = path.join(STORAGE_ROOT, "audit-events.json");

export async function readAuditEvents(): Promise<AuditEventRecord[]> {
  try {
    const raw = await fs.readFile(AUDIT_FILE, "utf8");
    const parsed = JSON.parse(raw) as AuditEventRecord[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function appendAuditEvent(params: {
  actor: string;
  action: string;
  zoneId: string;
  sessionId?: string;
  details: string;
  dataSource: DataSourceLabel;
}): Promise<AuditEventRecord> {
  const existing = await readAuditEvents();
  const record: AuditEventRecord = {
    id: `aud-${crypto.randomUUID().slice(0, 8)}`,
    timestamp: new Date().toISOString(),
    actor: params.actor,
    action: params.action,
    zoneId: params.zoneId,
    sessionId: params.sessionId,
    details: params.details,
    dataSource: params.dataSource,
  };
  const updated = [record, ...existing].slice(0, 200);
  await fs.mkdir(STORAGE_ROOT, { recursive: true });
  const tmp = `${AUDIT_FILE}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(updated, null, 2), "utf8");
  await fs.rename(tmp, AUDIT_FILE);
  return record;
}
