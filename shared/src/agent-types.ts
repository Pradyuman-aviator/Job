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

