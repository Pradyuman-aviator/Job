/** Shared contracts for the Job Agent screens and server. */

export type SourceKind =
  | "greenhouse"
  | "lever"
  | "ashby"
  | "jobicy"
  | "freehire"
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
  | "fee"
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

export type Opening = {
  id: string;
  key: string;
  sourceId: string | null;
  sourceKind: SourceKind;
  sourceLabel: string;
  employer: string;
  requisitionId: string | null;
  title: string;
  location: string;
  url: string;
  applyUrl: string;
  description: string;
  postedAt: string | null;
  firstSeenAt: string;
  changedAt: string | null;
  verifiedAt: string | null;
  closedAt: string | null;
  deadlineAt: string | null;
  state: OpeningState;
  route: "watched" | "unfamiliar" | "manual";
  decision: Decision | null;
  decidedAt: string | null;
  laterUntil: string | null;
  changeNote: string | null;
  firstShownOn: string | null;
  repostOf: string | null;
  questions: FormQuestion[] | null;
};

export type FormQuestion = { label: string; required: boolean; type: string };

/** A company the person never wants to see. */
export type HiddenEmployer = { name: string; at: string };

/** Rupees as the posting states them: a month for a stipend, a year for CTC. */
export type StatedPay = {
  stipend: { low: number; high: number } | null;
  ctc: { low: number; high: number } | null;
};

export type EvaluatedOpening = {
  opening: Omit<Opening, "description">;
  checks: EligibilityCheck[];
  verdict: Verdict;
  fit: RoleFit;
  priority: number;
  why: string[];
  pay: StatedPay;
  /** Why this may be a job nobody is hiring for, or null. */
  ghost: string | null;
  blockers: string[];
  nextAction: string;
  minutes: number;
  connections: number;
  siblings: Array<{
    id: string;
    location: string;
    requisitionId: string | null;
  }>;
};

export type AnswerUnit =
  | "text"
  | "month"
  | "date"
  | "yes_no"
  | "inr_per_month"
  | "inr_per_year"
  | "days"
  | "number"
  | "list";

export type IntentDefinition = {
  id: string;
  label: string;
  help: string;
  unit: AnswerUnit;
  /** Days before the answer should be confirmed again. */
  freshDays: number | null;
  /** Always shown for approval on each form, even when saved. */
  sensitive: boolean;
};

export type SavedAnswer = {
  intent: string;
  context: string;
  value: string;
  unit: AnswerUnit;
  approvedAt: string;
  expiresAt: string | null;
  stale: boolean;
};

export type PendingQuestion = {
  intent: string;
  context: string;
  label: string;
  help: string;
  unit: AnswerUnit;
  wordings: string[];
  affects: Array<{ id: string; title: string; employer: string }>;
  staleValue: string | null;
};

export type ProofStatus = "unconfirmed" | "confirmed" | "blocked";
export type LinkStatus = "unchecked" | "ok" | "broken";

export type ProofItem = {
  id: string;
  group: string;
  text: string;
  sourceUrl: string | null;
  linkStatus: LinkStatus;
  linkCheckedAt: string | null;
  status: ProofStatus;
  skills: string[];
  domains: string[];
  origin: string;
};

export type ClaimFinding = {
  sentence: string;
  ok: boolean;
  reason: string;
  proofId: string | null;
};

export type SheetRow = {
  question: string;
  required: boolean;
  intent: string | null;
  status: "ready" | "needs_you" | "yours_to_tick";
  value: string | null;
  note: string;
};

/** A cover letter that says nothing the resume does not. */
export type Letter = {
  text: string;
  /** Sentences Qwen wrote that the resume does not back up. */
  removed: Array<{ sentence: string; reason: string }>;
  by: "qwen" | "resume";
  /** True once you changed it. */
  edited?: boolean;
  /** Why Qwen could not write it, when that is known. */
  problem: string | null;
  at: string;
};

export type Packet = {
  openingId: string;
  evidence: Array<{ need: string; required: boolean; proof: ProofItem | null }>;
  resumeEdits: Array<{ change: string; because: string }>;
  leadProof: ProofItem[];
  sheet: SheetRow[];
  sheetSource: string;
  intro: { text: string; findings: ClaimFinding[]; to: string | null } | null;
  letter: Letter | null;
  interview: string[];
};

export type Contact = {
  id: string;
  name: string;
  company: string;
  role: string;
  relation: string;
  url: string | null;
  source: string;
  lastContactAt: string | null;
  followUpOn: string | null;
};

/** Somebody you do not know, tied to an employer by a public page. */
export type Referrer = {
  name: string;
  about: string;
  /** Why the app thinks they work there. */
  why: string;
  /** Where you came across them, as the message says it. */
  hook: string;
  sources: Array<{ label: string; url: string }>;
  /** A LinkedIn search you open yourself. */
  linkedin: string;
  message: string;
  findings: ClaimFinding[];
  messagedAt: string | null;
};
export type ReferralRow = {
  id: string;
  employer: string;
  title: string;
  at: string | null;
  found: number;
  running: boolean;
};
export type Referrals = {
  /** Is the search engine on this computer on? */
  webSearch: boolean;
  /** Companies you typed. */
  searches: ReferralRow[];
  /** Jobs you chose to pursue. */
  jobs: ReferralRow[];
};
export type ReferrerSearch = {
  employer: string;
  title: string;
  running: boolean;
  now: string | null;
  at: string | null;
  people: Referrer[];
  /** What could not be read, or was read and gave nobody. */
  notes: string[];
  college: string;
  alumni: string | null;
};

export type SubmissionState =
  | "preparing"
  | "submitted"
  | "confirmed"
  | "uncertain";

export type Submission = {
  id: string;
  openingId: string;
  employer: string;
  title: string;
  location: string;
  state: SubmissionState;
  at: string;
  receipt: string | null;
  note: string;
};

export type InboxKind =
  | "assessment"
  | "interview"
  | "offer"
  | "rejection"
  | "receipt"
  | "other";

export type InboxItem = {
  id: string;
  kind: InboxKind;
  subject: string;
  body: string;
  receivedAt: string;
  dueAt: string | null;
  dueText: string | null;
  dueZone: string | null;
  openingId: string | null;
  candidates: Array<{ id: string; title: string; location: string }>;
  done: boolean;
};

export type PlanStep = {
  title: string;
  detail: string;
  minutes: number;
  link: string;
};

export type TodayBrief = {
  generatedAt: string;
  queue: EvaluatedOpening[];
  waiting: EvaluatedOpening[];
  changed: EvaluatedOpening[];
  urgent: InboxItem[];
  questionCount: number;
  uncertain: Submission[];
  plan: PlanStep[];
  scan: ScanStatus;
  setup: { answers: number; proof: number; sources: number };
  counts: {
    open: number;
    excluded: number;
    offRole: number;
    failedSources: number;
  };
};

export type ScanStatus = {
  running: boolean;
  startedAt: string | null;
  finishedAt: string | null;
  done: number;
  total: number;
  found: number;
  failed: number;
};

export type AgentRules = {
  maxYears: number;
  allowSenior: boolean;
  countries: string[];
  includeRemoteUnstated: boolean;
  dailyLimit: number;
  coachOn: boolean;
};

export type RuleChange = {
  rules: AgentRules;
  added: Array<{ id: string; title: string; employer: string }>;
  removed: Array<{ id: string; title: string; employer: string }>;
};

export type CoachState = {
  weekOf: string;
  plan: { what: string; when: string; where: string; ifThen: string } | null;
  actions: Array<{ label: string; done: number; goal: number }>;
  goals: { applications: number; messages: number; practice: number };
  rejections: number;
  gaps: Array<{ skill: string; jobs: number }>;
  pay: Array<{ label: string; low: string; high: string; jobs: number }>;
  results: {
    reviewMinutes: number;
    shown: number;
    pursued: number;
    corrections: number;
  };
};

export type QwenJob = {
  title: string;
  employer: string;
  location: string;
  url: string;
};
export type QwenAnswer = {
  answer: string;
  jobs: QwenJob[];
  links: string[];
  /** Jobs and links removed because no page showed them. */
  dropped?: number;
};
export type QwenRun = {
  question: string;
  state: "working" | "done" | "failed";
  steps: Array<{ tool: string; input: string; ok: boolean }>;
  answer: QwenAnswer | null;
  error: string | null;
  /** False when the crawler was not there and Qwen worked without the web. */
  web: boolean;
};

export type FormCheck = {
  /** Fields with something in them. */
  fields: number;
  issues: Array<{ label: string; problem: string }>;
  /** False when only the fixed rules looked at the form. */
  qwen: boolean;
};
/** The four places the local model may help. */
export type QwenParts = {
  search: boolean;
  read: boolean;
  match: boolean;
  check: boolean;
};
export type QwenWork = {
  running: boolean;
  /** What it is doing now, in words. */
  now: string | null;
  finishedAt: string | null;
  error: string | null;
  read: number;
  settled: number;
  matched: number;
  employers: Array<{
    name: string;
    at: string;
    result: "found" | "none" | "failed";
    detail: string;
  }>;
};
