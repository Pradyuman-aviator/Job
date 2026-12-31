/**
 * India-aware eligibility. Reads the posting with fixed patterns, quotes the
 * words it relied on, and keeps "not stated" separate from "not allowed".
 * Technical skill is never used as evidence of eligibility.
 */
import type {
  AgentRules,
  CheckKey,
  CheckState,
  EligibilityCheck,
  Verdict,
} from "@shared/agent-types";
import { excerptAt } from "./text";

