/**
 * Scanning and the life of an opening. A source that fails leaves its jobs
 * untouched: "could not check" is never recorded as "nothing open".
 */
import { createHash } from "node:crypto";
import { logger } from "@infra/logger";
import { sanitizeUnknown } from "@infra/sanitize";
import type {
  AgentSource,
  FormQuestion,
  Opening,
  ScanStatus,
  SourceKind,
  SourceState,
} from "@shared/agent-types";
import { readPlace } from "./eligibility";
import { feedFor, type RawOpening } from "./feeds";
import { readFamily, titleKey } from "./fit";
import {
  all,
  get,
  insert,
  inTransaction,
  newId,
  nowIso,
  patch,
  type Row,
  readKv,
  run,
  tenant,
  writeKv,
} from "./store";

export type SourceRow = {
  id: string;
  kind: SourceKind;
  token: string;
  label: string;
  added_via: string;
  last_count: number | null;
};
