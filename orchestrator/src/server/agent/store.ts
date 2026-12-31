/**
 * Storage for the Job Agent. Tables live in the JobOps database so the
 * existing encrypted backup covers them. Every read and write is scoped
 * to the active tenant.
 */
import { randomUUID } from "node:crypto";
import { db } from "@server/db/index";
import { getActiveTenantId } from "@server/tenancy/context";
import type { AgentRules } from "@shared/agent-types";

