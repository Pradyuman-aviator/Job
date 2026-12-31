/** Shared contracts for the Job Agent screens and server. */

export type SourceKind =
  | "greenhouse"
  | "lever"
  | "ashby"
  | "smartrecruiters"
  | "jobicy"
  | "manual";

export type SourceState = "watching" | "candidate" | "paused";
export type SourceHealth = "never" | "ok" | "failed" | "suspicious";

export type AgentSource = {
  id: string;
  kind: SourceKind;
  token: string;
  label: string;
  state: SourceState;
  health: SourceHealth;
  lastAttemptAt: string | null;
  lastSuccessAt: string | null;
  lastError: string | null;
  lastCount: number | null;
  addedVia: string;
  addedAt: string;
  openings: number;
  shown: number;
  pursued: number;
};

export type CheckState =
  | "excluded"
  | "satisfied"
  | "preference"
  | "missing"
  | "conflict";

export type CheckKey =
  | "gradBatch"
  | "degree"
  | "cgpa"
  | "backlogs"
  | "experience"
  | "seniority"
  | "location"
  | "workAuth"
  | "dates"
  | "stipend"
  | "ctc"
  | "bond"
  | "ppo"
  | "noc";

export type EligibilityCheck = {
  key: CheckKey;
  label: string;
  state: CheckState;
  detail: string;
  /** Exact words from the posting, when there are any. */
  excerpt: string | null;
  /** Who can settle this: the posting, the employer, or you. */
  resolveBy: "nobody" | "employer" | "you";
  /** The answer that would settle it, when it is yours to give. */
  needsAnswer: string | null;
};

export type Verdict = "eligible" | "check" | "excluded";

export type RoleFamily = "core" | "adjacent" | "off";
export type FitBand = "strong" | "good" | "stretch" | "weak" | "unread";

export type SkillMatch = {
  skill: string;
  required: boolean;
  proofIds: string[];
  listed: boolean;
};

export type RoleFit = {
  family: RoleFamily;
  familyReason: string;
  band: FitBand;
  score: number;
  skills: SkillMatch[];
  domains: string[];
};

export type OpeningState = "open" | "unconfirmed" | "closed";
export type Decision = "pursue" | "later" | "skip";

