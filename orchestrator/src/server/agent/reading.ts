/**
 * What the local model read in a posting where the fixed rules found nothing.
 * Each point needs a quote that is really in the posting. A reading can settle
 * a check or raise a doubt. It can never hide a job from you.
 */
import type { EligibilityCheck } from "@shared/agent-types";
import type { Facts } from "./eligibility";
import { wasSeen } from "./qwen";

export type Reading = {
  batch: { quote: string; from: number; to: number } | null;
  degree: { quote: string; anyBranch: boolean } | null;
  years: { quote: string; years: number } | null;
  place: { quote: string; india: boolean } | null;
};

const text = { type: "string" };
const number = { type: ["integer", "null"] };
export const READING_SCHEMA = {
  type: "object",
  properties: {
    batch_quote: text,
    batch_from: number,
    batch_to: number,
    degree_quote: text,
    degree_rule: {
      type: "string",
      enum: ["any_branch", "computer_science_only", "not_stated"],
    },
