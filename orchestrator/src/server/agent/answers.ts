/**
 * The answer bank. Two questions share an answer only when they mean the
 * same thing in the same unit. A stipend is never turned into a CTC.
 */
import type {
  FormQuestion,
  IntentDefinition,
  SavedAnswer,
  SheetRow,
} from "@shared/agent-types";
import type { Facts } from "./eligibility";
import { all, nowIso, run, tenant } from "./store";

const def = (
  id: string,
  label: string,
  help: string,
  unit: IntentDefinition["unit"],
  freshDays: number | null = null,
  sensitive = false,
): IntentDefinition => ({ id, label, help, unit, freshDays, sensitive });

export const INTENTS: IntentDefinition[] = [
  def(
    "grad_month",
    "When do you graduate?",
    "Month and year on your degree. Used to check batch rules.",
    "month",
  ),
  def("degree", "Which degree are you doing?", "For example B.Tech.", "text"),
  def(
    "branch",
    "What is your branch?",
    "Your exact branch, for example Civil Engineering.",
    "text",
  ),
  def(
    "cities",
    "Which cities can you work in?",
    "Separate with commas. Write “any” if location does not matter.",
    "list",
    120,
  ),
  def(
    "relocate",
    "Would you relocate for a job?",
    "Applies to cities outside your list.",
    "yes_no",
    120,
  ),
  def(
    "available_from",
    "When can you start?",
    "The first date you are free. Exams and college permission count.",
    "date",
    60,
  ),
  def(
    "full_time",
    "Can you work full time during the internship?",
    "Say no if classes would overlap.",
    "yes_no",
    60,
  ),
  def(
    "stipend_min",
    "Lowest monthly stipend you would accept?",
    "Never used as a yearly CTC.",
    "inr_per_month",
    120,
  ),
  def(
    "ctc_min",
    "Lowest yearly CTC you would accept?",
    "Rupees per year, for full-time roles.",
    "inr_per_year",
    120,
  ),
  def(
    "cgpa",
    "What is your CGPA?",
    "Write it with the scale, for example 8.1/10.",
    "text",
    180,
  ),
  def(
    "percentage",
    "What percentage does your college certify?",
    "Only use your college's own conversion.",
    "number",
    180,
  ),
  def(
    "backlogs",
    "How many active backlogs do you have?",
    "Write 0 if none.",
    "number",
    120,
  ),
  def(
    "noc",
    "Can you get a no-objection certificate from college?",
    "Some internships ask for one.",
    "yes_no",
    120,
  ),
  def(
    "bond",
    "Would you accept a service bond?",
    "A bond can make you pay if you leave early.",
    "yes_no",
    180,
  ),
  def(
    "current_ctc",
    "What is your current CTC?",
    "Yearly rupees. If you have never had a salary, answer 0 yourself.",
    "inr_per_year",
    90,
    true,
  ),
  def(
    "expected_ctc",
    "What yearly CTC do you expect?",
    "Rupees per year for this job. Your stipend is not used here.",
    "inr_per_year",
    60,
    true,
  ),
  def(
    "expected_stipend",
    "What monthly stipend do you expect?",
    "Rupees per month for this internship.",
    "inr_per_month",
    60,
    true,
  ),
  def(
    "notice_period",
    "What is your notice period?",
    "In days. Do not guess: 0 means you can start at once.",
    "days",
    60,
    true,
  ),
  def(
    "location_ok",
    "Can you work from this place?",
    "Answer for the named city only.",
    "yes_no",
    60,
  ),
  def(
    "work_auth",
    "Are you legally allowed to work in this country?",
    "Answer for the named country only.",
    "yes_no",
    365,
    true,
  ),
  def(
    "sponsorship",
    "Do you need visa sponsorship?",
    "Answer for the named country only.",
    "yes_no",
    365,
    true,
  ),
  def(
    "phone",
    "Which phone number should employers use?",
    "Stays on this laptop.",
    "text",
  ),
  def(
    "email",
    "Which email should employers use?",
    "Stays on this laptop.",
    "text",
  ),
  def("first_name", "What is your first name?", "As on your resume.", "text"),
  def("last_name", "What is your last name?", "As on your resume.", "text"),
  def("linkedin", "What is your LinkedIn link?", "Full link.", "text"),
  def("github", "What is your GitHub link?", "Full link.", "text"),
  def("portfolio", "What is your portfolio link?", "Full link.", "text"),
  def(
    "heard_from",
    "How did you hear about jobs like this?",
    "Used only when a form asks.",
    "text",
  ),
  def(
    "relatives",
    "Do you have relatives at this company?",
    "Answered for each company.",
    "yes_no",
    null,
    true,
  ),
  def(
    "worked_before",
    "Have you worked at this company before?",
    "Answered for each company.",
    "yes_no",
    null,
    true,
  ),
];
export const INTENT = new Map(INTENTS.map((item) => [item.id, item]));

/** Asked first, because each one settles many postings at once. */
export const SETUP_INTENTS = [
  "grad_month",
  "degree",
  "branch",
  "cities",
  "relocate",
  "available_from",
  "stipend_min",
];

const PLACES =
  /\b(bengaluru|bangalore|hyderabad|mumbai|pune|gurgaon|gurugram|noida|delhi|chennai|kolkata|ahmedabad|jaipur|india|united states|us|uk|singapore|germany|canada|remote)\b/i;

const PATTERNS: Array<[string, RegExp]> = [
  ["first_name", /^\s*(?:legal |preferred )?first name|^given name/i],
  ["last_name", /^\s*(?:legal )?last name|^surname|^family name/i],
  ["email", /^\s*e-?mail/i],
  ["phone", /^\s*(?:phone|mobile|contact number)/i],
  ["linkedin", /linked\s?in/i],
  ["github", /git\s?hub/i],
  ["portfolio", /portfolio|personal (?:web)?site|^website/i],
  [
    "current_ctc",
    /\b(?:current|present|last(?: drawn)?)\b[^?]{0,30}\b(?:ctc|salary|compensation|package)\b/i,
  ],
  ["expected_stipend", /\bstipend\b/i],
  [
    "expected_ctc",
    /\b(?:expected|desired|expectation)\w*\b[^?]{0,40}\b(?:ctc|salary|compensation|package)\b|\b(?:ctc|salary|compensation)\b[^?]{0,20}\bexpectation/i,
  ],
  ["notice_period", /\bnotice period\b|how soon can you (?:join|start)/i],
  ["sponsorship", /\bsponsor/i],
  [
    "work_auth",
    /\b(?:authori[sz]ed|legally|eligible|right) to work\b|\bwork (?:authori[sz]ation|permit)\b/i,
  ],
  ["relatives", /\brelatives?\b|\bfamily members?\b/i],
  [
    "worked_before",
    /\b(?:previously|ever|formerly)\b[^?]{0,40}\b(?:employed|worked|work)\b|former employee/i,
  ],
  [
    "grad_month",
    /\bgraduat\w+ (?:date|month|year)|\b(?:when|expected)[^?]{0,30}graduat|year of (?:graduation|passing)/i,
  ],
  ["cgpa", /\bc?gpa\b/i],
  ["backlogs", /\bbacklogs?\b/i],
  ["noc", /\bnoc\b|no[- ]objection/i],
  [
    "available_from",
    /\b(?:earliest|available|when)\b[^?]{0,30}\b(?:start|join|begin)|start date(?! (?:month|year))|availability date/i,
  ],
  [
    "full_time",
    /\bfull[- ]time\b[^?]{0,40}\b(?:available|availability|work|intern)|available[^?]{0,30}full[- ]time/i,
  ],
  [
    "location_ok",
    /\b(?:open to|comfortable|willing|able|ok|okay|based|located|relocat\w+|work(?:ing)? (?:from|in|out of))\b[^?]*\b(?:location|office|relocat\w+|on-?site|bengaluru|bangalore|hyderabad|mumbai|pune|gurgaon|gurugram|noida|delhi|chennai)\b/i,
  ],
  ["degree", /^\s*(?:degree|highest qualification|education level)/i],
  [
    "branch",
    /\b(?:branch|major|specialization|specialisation|field of study|discipline)\b/i,
  ],
  ["heard_from", /how did you (?:hear|find|learn)/i],
];

const CONSENT =
  /\b(?:consent|agree|acknowledge|declare|certify|confirm that|privacy (?:policy|notice)|terms|background (?:check|verification)|i understand)\b/i;
export const PRIVATE =
  /\b(?:gender|sex\b|race|ethnic\w*|disabilit\w*|veteran|caste|category|religion|marital|date of birth|\bdob\b|\bage\b|sexual orientation|pronouns|aadhaar|passport|\bpan\b|bank)/i;

export type ReadQuestion = {
  intent: string | null;
  context: string;
  consent: boolean;
  personal: boolean;
  /** Matched by Qwen, not by a fixed pattern. */
  guessed?: boolean;
};

export function readQuestion(
  label: string,
  employer: string,
  location: string,
  matches: Record<string, string> = {},
): ReadQuestion {
  const text = label.replace(/[*✱]/g, "").replace(/\s+/g, " ").trim();
  if (PRIVATE.test(text))
    return { intent: null, context: "", consent: false, personal: true };
  const sure = PATTERNS.find(([, pattern]) => pattern.test(text))?.[0] ?? null;
  const learned = INTENT.has(matches[text]) ? matches[text] : null;
  const intent = sure ?? (CONSENT.test(text) ? null : learned);
  if (!intent && CONSENT.test(text))
    return { intent: null, context: "", consent: true, personal: false };
  let context = "";
  if (intent === "relatives" || intent === "worked_before") context = employer;
  else if (["location_ok", "work_auth", "sponsorship"].includes(intent ?? "")) {
    const place = text.match(PLACES)?.[0] ?? location.split(/[,;|]/)[0] ?? "";
    context = place
      .toLowerCase()
      .replace("bangalore", "bengaluru")
      .replace("gurgaon", "gurugram")
      .trim();
  } else if (["expected_ctc", "expected_stipend"].includes(intent ?? ""))
    context = employer;
  return {
    intent,
    context,
    consent: false,
    personal: false,
    guessed: !sure && Boolean(intent),
  };
}

export function listAnswers(): SavedAnswer[] {
  const now = nowIso();
  return all(
    "SELECT * FROM agent_answers WHERE tenant_id=? ORDER BY intent",
    tenant(),
  ).map((row) => ({
    intent: String(row.intent),
    context: String(row.context),
    value: String(row.value),
    unit: row.unit as SavedAnswer["unit"],
    approvedAt: String(row.approved_at),
    expiresAt: row.expires_at as string | null,
    stale: Boolean(row.expires_at && String(row.expires_at) < now),
  }));
}

export function validateAnswer(intent: string, raw: string): string {
  const definition = INTENT.get(intent);
  if (!definition) throw new Error("Unknown question");
  const value = raw.trim();
  if (!value) throw new Error("Write an answer first");
  if (value.length > 500)
    throw new Error("Keep the answer under 500 characters");
  switch (definition.unit) {
    case "month":
      if (!/^20[2-4]\d-(0[1-9]|1[0-2])$/.test(value))
        throw new Error("Use a month and year");
      return value;
    case "date":
      if (
        !/^20[2-4]\d-\d\d-\d\d$/.test(value) ||
        Number.isNaN(Date.parse(value))
      )
        throw new Error("Use a full date");
      return value;
    case "yes_no":
      if (!/^(yes|no)$/i.test(value)) throw new Error("Answer yes or no");
      return value.toLowerCase();
    case "inr_per_month":
    case "inr_per_year":
    case "days":
    case "number": {
      const number = Number(value.replace(/[₹,\s]/g, ""));
      if (!Number.isFinite(number) || number < 0)
        throw new Error("Use a number, without words");
      return String(number);
    }
    default:
      if (intent === "cgpa" && !/^\d+(\.\d+)?\s*\/\s*\d+(\.\d+)?$/.test(value))
        throw new Error("Include the scale, for example 8.1/10");
      return value;
  }
}

export function saveAnswer(intent: string, context: string, raw: string): void {
  const definition = INTENT.get(intent);
  const value = validateAnswer(intent, raw);
  const expires = definition?.freshDays
    ? new Date(Date.now() + definition.freshDays * 86_400_000).toISOString()
    : null;
  run(
    `INSERT INTO agent_answers VALUES (?,?,?,?,?,?,?)
     ON CONFLICT (tenant_id,intent,context) DO UPDATE SET
     value=excluded.value, approved_at=excluded.approved_at, expires_at=excluded.expires_at`,
    tenant(),
    intent,
    context,
    value,
    definition?.unit ?? "text",
    nowIso(),
    expires,
  );
}

export function deleteAnswer(intent: string, context: string): void {
  run(
    "DELETE FROM agent_answers WHERE tenant_id=? AND intent=? AND context=?",
    tenant(),
    intent,
    context,
  );
}

/** Expired answers count as unknown, so nothing old is used silently. */
export function readFacts(answers = listAnswers()): Facts {
  const value = (intent: string) =>
    answers.find(
      (item) => item.intent === intent && item.context === "" && !item.stale,
    )?.value ?? null;
  const number = (intent: string) =>
    value(intent) === null ? null : Number(value(intent));
  const cgpa = value("cgpa")?.split("/").map(Number);
  return {
    gradMonth: value("grad_month"),
    degree: value("degree"),
    branch: value("branch"),
    cgpa: cgpa?.[0] ?? null,
    cgpaScale: cgpa?.[1] ?? null,
    backlogs: number("backlogs"),
    availableFrom: value("available_from"),
    fullTime: value("full_time"),
    cities: (value("cities") ?? "")
      .split(",")
      .map((city) => city.trim())
      .filter(Boolean),
    relocate: value("relocate"),
    stipendMin: number("stipend_min"),
    ctcMin: number("ctc_min"),
    noc: value("noc"),
    bond: value("bond"),
  };
}

const UNIT_WORDS: Partial<Record<IntentDefinition["unit"], string>> = {
  inr_per_month: "rupees a month",
  inr_per_year: "rupees a year",
  days: "days",
};

export function buildSheet(
  questions: FormQuestion[],
  employer: string,
  location: string,
  answers: SavedAnswer[],
  matches: Record<string, string> = {},
): SheetRow[] {
  return questions.map((question) => {
    const read = readQuestion(question.label, employer, location, matches);
    const base = {
      question: question.label,
      required: question.required,
      intent: read.intent,
    };
    if (/^(resume|cv\b|cover letter)/i.test(question.label.trim()))
      return {
        ...base,
        status: "yours_to_tick",
        value: null,
        note: "Attach the file yourself after checking it.",
      };
    if (read.personal)
      return {
        ...base,
        status: "yours_to_tick",
        value: null,
        note: "Private question. The app never fills this.",
      };
    if (read.consent)
      return {
        ...base,
        status: "yours_to_tick",
        value: null,
        note: "Read it and accept it yourself.",
      };
    if (!read.intent)
      return {
        ...base,
        status: "needs_you",
        value: null,
        note: "No saved answer matches this wording.",
      };
    const saved = answers.find(
      (item) => item.intent === read.intent && item.context === read.context,
    );
    if (!saved)
      return {
        ...base,
        status: "needs_you",
        value: null,
        note: read.context
          ? `Not answered for ${read.context}.`
          : "Not answered yet.",
      };
    if (saved.stale)
      return {
        ...base,
        status: "needs_you",
        value: null,
        note: `Old answer “${saved.value}” needs confirming.`,
      };
    const unit = UNIT_WORDS[saved.unit];
    return {
      ...base,
      status: "ready",
      value: saved.value,
      note: read.guessed
        ? `Qwen matched this to “${INTENT.get(read.intent)?.label}” Check it.`
        : INTENT.get(read.intent)?.sensitive
          ? `Check before sending${unit ? `. In ${unit}` : ""}.`
          : `Approved ${saved.approvedAt.slice(0, 10)}${unit ? `. In ${unit}` : ""}.`,
    };
  });
}
