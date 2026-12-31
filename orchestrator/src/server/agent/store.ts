/**
 * Storage for the Job Agent. Tables live in the JobOps database so the
 * existing encrypted backup covers them. Every read and write is scoped
 * to the active tenant.
 */
import { randomUUID } from "node:crypto";
import { db } from "@server/db/index";
import { getActiveTenantId } from "@server/tenancy/context";
import type { AgentRules } from "@shared/agent-types";

const TABLES = `
CREATE TABLE IF NOT EXISTS agent_sources (
  id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, kind TEXT NOT NULL,
  token TEXT NOT NULL, label TEXT NOT NULL, state TEXT NOT NULL,
  health TEXT NOT NULL DEFAULT 'never', last_attempt_at TEXT,
  last_success_at TEXT, last_error TEXT, last_count INTEGER,
  added_via TEXT NOT NULL, added_at TEXT NOT NULL,
  UNIQUE (tenant_id, kind, token)
);
CREATE TABLE IF NOT EXISTS agent_openings (
  id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, key TEXT NOT NULL,
  source_id TEXT, source_kind TEXT NOT NULL, source_label TEXT NOT NULL,
  employer TEXT NOT NULL, requisition_id TEXT, title TEXT NOT NULL,
  location TEXT NOT NULL, url TEXT NOT NULL, apply_url TEXT NOT NULL,
  description TEXT NOT NULL, posted_at TEXT, first_seen_at TEXT NOT NULL,
  changed_at TEXT, verified_at TEXT, closed_at TEXT, deadline_at TEXT,
  state TEXT NOT NULL, missed INTEGER NOT NULL DEFAULT 0,
  route TEXT NOT NULL, material TEXT NOT NULL, decision TEXT,
  decided_at TEXT, later_until TEXT, change_note TEXT,
  first_shown_on TEXT, repost_of TEXT, questions TEXT, updated_token TEXT,
  UNIQUE (tenant_id, key)
);
CREATE INDEX IF NOT EXISTS idx_agent_openings_source
  ON agent_openings (tenant_id, source_id, state);
CREATE TABLE IF NOT EXISTS agent_aliases (
  tenant_id TEXT NOT NULL, url TEXT NOT NULL, opening_id TEXT NOT NULL,
  PRIMARY KEY (tenant_id, url)
);
CREATE TABLE IF NOT EXISTS agent_readings (
  tenant_id TEXT NOT NULL, opening_id TEXT NOT NULL, material TEXT NOT NULL,
  at TEXT NOT NULL, reading TEXT NOT NULL,
  PRIMARY KEY (tenant_id, opening_id)
);
CREATE TABLE IF NOT EXISTS agent_answers (
  tenant_id TEXT NOT NULL, intent TEXT NOT NULL,
  context TEXT NOT NULL DEFAULT '', value TEXT NOT NULL, unit TEXT NOT NULL,
  approved_at TEXT NOT NULL, expires_at TEXT,
  PRIMARY KEY (tenant_id, intent, context)
);
CREATE TABLE IF NOT EXISTS agent_proof (
  id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, grp TEXT NOT NULL,
  text TEXT NOT NULL, source_url TEXT, link_status TEXT NOT NULL,
  link_checked_at TEXT, status TEXT NOT NULL, skills TEXT NOT NULL,
  domains TEXT NOT NULL, origin TEXT NOT NULL, position INTEGER NOT NULL,
  UNIQUE (tenant_id, grp, text)
);
CREATE TABLE IF NOT EXISTS agent_contacts (
  id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, name TEXT NOT NULL,
  company TEXT NOT NULL, company_key TEXT NOT NULL, role TEXT NOT NULL,
  relation TEXT NOT NULL, url TEXT, source TEXT NOT NULL,
  last_contact_at TEXT, follow_up_on TEXT,
  UNIQUE (tenant_id, name, company)
);
CREATE TABLE IF NOT EXISTS agent_submissions (
  id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, opening_id TEXT NOT NULL,
  state TEXT NOT NULL, at TEXT NOT NULL, receipt TEXT, note TEXT NOT NULL,
  snapshot TEXT NOT NULL, UNIQUE (tenant_id, opening_id)
);
CREATE TABLE IF NOT EXISTS agent_inbox (
  id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, kind TEXT NOT NULL,
  subject TEXT NOT NULL, body TEXT NOT NULL, received_at TEXT NOT NULL,
  due_at TEXT, due_text TEXT, due_zone TEXT, opening_id TEXT,
  candidates TEXT NOT NULL, done INTEGER NOT NULL DEFAULT 0,
  external_id TEXT, UNIQUE (tenant_id, external_id)
);
CREATE TABLE IF NOT EXISTS agent_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT, tenant_id TEXT NOT NULL,
  at TEXT NOT NULL, kind TEXT NOT NULL, ref TEXT, detail TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_agent_events ON agent_events (tenant_id, kind, at);
CREATE TABLE IF NOT EXISTS agent_kv (
  tenant_id TEXT NOT NULL, key TEXT NOT NULL, value TEXT NOT NULL,
  PRIMARY KEY (tenant_id, key)
);`;

let ready = false;

export type Row = Record<string, string | number | null>;

export function sql() {
  const client = db.$client;
  if (!ready) {
    client.exec(TABLES);
    ready = true;
  }
  return client;
}

export function all(query: string, ...args: unknown[]): Row[] {
  return sql()
    .prepare(query)
    .all(...args) as Row[];
}
export function get(query: string, ...args: unknown[]): Row | undefined {
  return sql()
    .prepare(query)
    .get(...args) as Row | undefined;
}
export function run(query: string, ...args: unknown[]) {
  return sql()
    .prepare(query)
    .run(...args);
}
export function inTransaction<T>(work: () => T): T {
  return sql().transaction(work)();
}

export const tenant = () => getActiveTenantId();
export const newId = () => randomUUID();
export const nowIso = () => new Date().toISOString();

export function insert(table: string, row: Row): void {
  const names = Object.keys(row);
  run(
    `INSERT INTO ${table} (${names.join(",")}) VALUES (${names.map(() => "?").join(",")})`,
    ...names.map((name) => row[name]),
  );
}

export function patch(table: string, id: string, row: Row): void {
  const names = Object.keys(row);
  run(
    `UPDATE ${table} SET ${names.map((name) => `${name}=?`).join(",")} WHERE id=? AND tenant_id=?`,
    ...names.map((name) => row[name]),
    id,
    tenant(),
  );
}

export function readKv<T>(key: string, fallback: T): T {
  const row = get(
    "SELECT value FROM agent_kv WHERE tenant_id=? AND key=?",
    tenant(),
    key,
  );
  return row ? (JSON.parse(String(row.value)) as T) : fallback;
}
export function writeKv(key: string, value: unknown): void {
  run(
    "INSERT INTO agent_kv VALUES (?,?,?) ON CONFLICT (tenant_id,key) DO UPDATE SET value=excluded.value",
    tenant(),
    key,
    JSON.stringify(value),
  );
}

export function logEvent(kind: string, ref: string | null, detail = ""): void {
  run(
    "INSERT INTO agent_events (tenant_id,at,kind,ref,detail) VALUES (?,?,?,?,?)",
    tenant(),
    nowIso(),
    kind,
    ref,
    detail,
  );
}
export function countEvents(kind: string, since: string): number {
  return Number(
    get(
      "SELECT COUNT(*) n FROM agent_events WHERE tenant_id=? AND kind=? AND at>=?",
      tenant(),
      kind,
      since,
    )?.n ?? 0,
  );
}

export const DEFAULT_RULES: AgentRules = {
  maxYears: 1,
  allowSenior: false,
  countries: ["IN"],
  includeRemoteUnstated: true,
  dailyLimit: 10,
  coachOn: true,
};
export function getRules(): AgentRules {
  return { ...DEFAULT_RULES, ...readKv<Partial<AgentRules>>("rules", {}) };
}
