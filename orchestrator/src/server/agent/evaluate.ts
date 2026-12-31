/** Combines eligibility, fit and timing. The three stay separate on screen. */
import { createHash } from "node:crypto";
import type {
  AgentRules,
  EligibilityCheck,
  EvaluatedOpening,
  Opening,
  ProofItem,
  RoleFit,
  RuleChange,
} from "@shared/agent-types";
import { readFacts } from "./answers";
import {
  checkEligibility,
  type Facts,
  readLevel,
  verdictOf,
} from "./eligibility";
import { scoreFit, titleKey } from "./fit";
import { listedSkills, listProof } from "./proof";
import { toOpening } from "./scan";
import { all, get, getRules, tenant } from "./store";
import { normalizeName } from "./text";

const DAY = 86_400_000;
const cache = new Map<string, { checks: EligibilityCheck[]; fit: RoleFit }>();

export type Context = {
  facts: Facts;
  rules: AgentRules;
  proof: ProofItem[];
  listed: string[];
  stamp: string;
  now: number;
  people: Map<string, number>;
};
