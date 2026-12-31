/** Combines eligibility, fit and timing. The three stay separate on screen. */
import { createHash } from "node:crypto";
import type {
  AgentRules,
  EligibilityCheck,
  EvaluatedOpening,
  Opening,
  ProofItem,
  QwenParts,
  RoleFit,
  RuleChange,
  StatedPay,
} from "@shared/agent-types";
import { readFacts } from "./answers";
import {
  checkEligibility,
  type Facts,
  readLevel,
  verdictOf,
} from "./eligibility";
import { scoreFit, titleKey } from "./fit";
import { ghostSign } from "./ghost";
import { employerKey, hiddenKeys } from "./hidden";
import { statedPay } from "./pay";
import { listedSkills, listProof } from "./proof";
import { applyReading, type Reading } from "./reading";
import { toOpening } from "./scan";
import { all, get, getRules, readKv, tenant } from "./store";
import { normalizeName } from "./text";

const DAY = 86_400_000;
const LIMIT = 20_000;
const checked = new Map<string, EligibilityCheck[]>();
const fitted = new Map<string, RoleFit>();
const paid = new Map<string, StatedPay>();

function remember<T>(cache: Map<string, T>, key: string, work: () => T): T {
  const known = cache.get(key);
  if (known !== undefined) return known;
  const value = work();
  if (cache.size > LIMIT) cache.clear();
  cache.set(key, value);
  return value;
}
const stampOf = (value: unknown) =>
  createHash("sha1").update(JSON.stringify(value)).digest("hex");

export type Context = {
  facts: Facts;
  rules: AgentRules;
  proof: ProofItem[];
  listed: string[];
  /** Eligibility depends on answers and rules, role fit only on proof. */
  answersStamp: string;
  proofStamp: string;
  now: number;
  people: Map<string, number>;
  hidden: Set<string>;
  readings: Map<string, { material: string; at: string; reading: Reading }>;
};

export function readContext(rules = getRules()): Context {
  const facts = readFacts();
  const proof = listProof();
  const listed = listedSkills();
  const people = new Map<string, number>();
  for (const row of all(
    "SELECT company_key k, COUNT(*) n FROM agent_contacts WHERE tenant_id=? GROUP BY company_key",
    tenant(),
  ))
    if (row.k) people.set(String(row.k), Number(row.n));
  const readings: Context["readings"] = new Map();
  const useReadings =
    readKv<Partial<QwenParts>>("qwen_parts", {}).read !== false;
  for (const row of useReadings
    ? all(
        "SELECT opening_id, material, at, reading FROM agent_readings WHERE tenant_id=?",
        tenant(),
      )
    : [])
    readings.set(String(row.opening_id), {
      material: String(row.material),
      at: String(row.at),
      reading: JSON.parse(String(row.reading)) as Reading,
    });
  return {
    facts,
    rules,
    proof,
    listed,
    answersStamp: stampOf([facts, rules]),
    proofStamp: stampOf([
      listed,
      proof
        .filter((item) => item.status === "confirmed")
        .map((item) => [item.id, item.skills, item.domains]),
    ]),
    now: Date.now(),
    people,
    hidden: hiddenKeys(),
    readings,
  };
}

export function evaluate(
  opening: Opening,
  material: string,
  context: Context,
): Omit<EvaluatedOpening, "siblings"> {
  // An edited posting makes the old reading worthless.
  const read = context.readings.get(opening.id);
  const reading = read?.material === material ? read : undefined;
  const posting = `${opening.id}|${material}`;
  const checks = remember(
    checked,
    `${posting}|${context.answersStamp}|${reading?.at}`,
    () =>
      applyReading(
        checkEligibility(opening, context.facts, context.rules),
        reading?.reading,
        context.facts,
        context.rules.maxYears,
      ),
  );
  const fit = remember(fitted, `${posting}|${context.proofStamp}`, () =>
    scoreFit(opening.title, opening.description, context.proof, context.listed),
  );
  const verdict = verdictOf(checks);
  const connections = context.people.get(normalizeName(opening.employer)) ?? 0;
  const why: string[] = [];
  let priority = fit.score * 100;

  const matched = fit.skills.filter((item) => item.proofIds.length > 0);
  if (matched.length > 0)
    why.push(
      `You have proof for ${matched
        .slice(0, 4)
        .map((item) => item.skill)
        .join(", ")}`,
    );
  if (fit.domains.length > 0)
    why.push(`Close to your work in ${fit.domains[0].toLowerCase()}`);
  const early = readLevel(opening.title) === "early";
  if (early) {
    priority += 12;
    why.push(
      /intern/i.test(opening.title)
        ? "It is an internship"
        : "Early-career title",
    );
  }
  const posted = Date.parse(opening.postedAt ?? opening.firstSeenAt);
  const age = Math.max(0, Math.floor((context.now - posted) / DAY));
  if (opening.postedAt && age <= 7)
    why.push(age <= 1 ? "Posted in the last day" : `Posted ${age} days ago`);
  priority +=
    age <= 3
      ? 12
      : age <= 7
        ? 8
        : age <= 21
          ? 3
          : age > 90
            ? -12
            : age > 45
              ? -6
              : 0;
  if (opening.deadlineAt) {
    const left = Math.ceil(
      (Date.parse(opening.deadlineAt) - context.now) / DAY,
    );
    if (left >= 0 && left <= 5) {
      priority += 10;
      why.push(left <= 1 ? "Closes within a day" : `Closes in ${left} days`);
    }
  }
  if (connections > 0) {
    priority += 10;
    why.push(
      connections === 1
        ? "You know 1 person there"
        : `You know ${connections} people there`,
    );
  }
  const ghost = ghostSign(opening, context.now);
  if (opening.repostOf) priority -= 6;
  if (verdict === "eligible") priority += 10;
  if (fit.family === "adjacent") why.push(fit.familyReason);

  const open = checks.filter(
    (item) => item.state === "missing" || item.state === "conflict",
  );
  priority -=
    open.length +
    open.reduce(
      (sum, item) =>
        // A junior title that wants years you do not have is a long shot.
        sum +
        (item.state !== "conflict" ? 0 : item.key === "experience" ? 25 : 5),
      0,
    ) +
    (fit.family === "adjacent" ? 10 : 0);
  const mine = [
    ...new Set(open.map((item) => item.needsAnswer).filter(Boolean)),
  ];
  const conflict = open.find((item) => item.state === "conflict");
  const { description: _text, ...shown } = opening;
  return {
    opening: shown,
    checks,
    verdict,
    fit,
    priority: Math.round(priority),
    why,
    pay: remember(paid, posting, () => statedPay(opening.description)),
    ghost,
    // Most postings name no batch or branch. That stays on the full page.
    blockers: open
      .filter(
        (item) =>
          item.excerpt || !["gradBatch", "degree", "dates"].includes(item.key),
      )
      .map((item) => item.detail),
    nextAction:
      verdict === "excluded"
        ? "Excluded by a rule"
        : mine.length > 0
          ? `Answer ${mine.length} ${mine.length === 1 ? "question" : "questions"}`
          : conflict
            ? `Ask the recruiter about: ${conflict.label.toLowerCase()}`
            : "Prepare the application",
    minutes: 2,
    connections,
  };
}

export function loadOpenings(
  where = "state<>'closed'",
  ...values: string[]
): Array<{ opening: Opening; material: string }> {
  return all(
    `SELECT * FROM agent_openings WHERE tenant_id=? AND (${where})`,
    tenant(),
    ...values,
  ).map((row) => ({ opening: toOpening(row), material: String(row.material) }));
}

/**
 * Same employer and title in another city is a separate vacancy, linked.
 * Hidden companies are left out, except for jobs already being pursued.
 */
export function evaluateAll(
  context = readContext(),
  where?: string,
  ...values: string[]
): EvaluatedOpening[] {
  const list = loadOpenings(where, ...values)
    .filter(
      ({ opening }) =>
        opening.decision === "pursue" ||
        !context.hidden.has(employerKey(opening.employer)),
    )
    .map(({ opening, material }) => evaluate(opening, material, context));
  const groups = new Map<string, typeof list>();
  for (const item of list) {
    const key = titleKey(item.opening.employer, item.opening.title);
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  return list.map((item) => ({
    ...item,
    siblings: (
      groups.get(titleKey(item.opening.employer, item.opening.title)) ?? []
    )
      .filter((other) => other.opening.id !== item.opening.id)
      .map(({ opening }) => ({
        id: opening.id,
        location: opening.location,
        requisitionId: opening.requisitionId,
      })),
  }));
}

export function evaluateOne(id: string): EvaluatedOpening | null {
  const row = get(
    "SELECT employer FROM agent_openings WHERE id=? AND tenant_id=?",
    id,
    tenant(),
  );
  if (!row) return null;
  return (
    evaluateAll(
      { ...readContext(), hidden: new Set() },
      "id=? OR (employer=? AND state<>'closed')",
      id,
      String(row.employer),
    ).find((item) => item.opening.id === id) ?? null
  );
}

/** Which decisions a rule change moves, worked out before it is saved. */
export function compareRules(next: AgentRules): RuleChange {
  const names = (list: EvaluatedOpening[]) =>
    list.map(({ opening }) => ({
      id: opening.id,
      title: opening.title,
      employer: opening.employer,
    }));
  const onRole = (list: EvaluatedOpening[]) =>
    list.filter((item) => item.fit.family !== "off");
  const before = onRole(evaluateAll(readContext()));
  const after = onRole(evaluateAll(readContext(next)));
  const was = new Map(before.map((item) => [item.opening.id, item.verdict]));
  return {
    rules: next,
    added: names(
      after.filter(
        (item) =>
          item.verdict !== "excluded" &&
          was.get(item.opening.id) === "excluded",
      ),
    ),
    removed: names(
      after.filter(
        (item) =>
          item.verdict === "excluded" &&
          was.get(item.opening.id) !== "excluded",
      ),
    ),
  };
}
