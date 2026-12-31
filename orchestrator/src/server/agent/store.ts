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
