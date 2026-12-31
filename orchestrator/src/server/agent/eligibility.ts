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

export type Facts = {
  /** YYYY-MM */ gradMonth: string | null;
  degree: string | null;
  branch: string | null;
  cgpa: number | null;
  cgpaScale: number | null;
  backlogs: number | null;
  availableFrom: string | null;
  fullTime: string | null;
  cities: string[];
  relocate: string | null;
  stipendMin: number | null;
  ctcMin: number | null;
  noc: string | null;
  bond: string | null;
};

export type Posting = {
  title: string;
  location: string;
  description: string;
};

