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

