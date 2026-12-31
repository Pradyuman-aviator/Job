/** The one screen that matters: a short list that stays the same all day. */
import type {
  EvaluatedOpening,
  PendingQuestion,
  PlanStep,
  TodayBrief,
} from "@shared/agent-types";
import { INTENT, listAnswers, readQuestion, SETUP_INTENTS } from "./answers";
import { type Context, evaluateAll, readContext } from "./evaluate";
import { listInbox } from "./inbox";
import { listMatches } from "./matching";
import { listProof } from "./proof";
import { listSources, scanStatus } from "./scan";
import { inTransaction, nowIso, patch } from "./store";
import { listSubmissions } from "./submissions";

/** Calendar day in India, so the list does not change at 5:30 in the morning. */
export const dayInIndia = (at = new Date()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(at);

const PER_EMPLOYER = 2;
const ADJACENT_A_DAY = 2;
const PREVIEW = 5;

export function chooseQueue(
  pool: EvaluatedOpening[],
  shownToday: EvaluatedOpening[],
  limit: number,
  hasProof: boolean,
): EvaluatedOpening[] {
  const employers = new Map<string, number>();
  const titles = new Set<string>();
  let adjacent = 0;
  const count = (item: EvaluatedOpening) => {
    employers.set(
      item.opening.employer,
      (employers.get(item.opening.employer) ?? 0) + 1,
    );
    titles.add(`${item.opening.employer}|${item.opening.title}`);
    if (item.fit.family === "adjacent") adjacent += 1;
  };
  shownToday.forEach(count);
  const picked: EvaluatedOpening[] = [];
  for (const item of [...pool].sort((a, b) => b.priority - a.priority)) {
    if (shownToday.length + picked.length >= limit) break;
    if (item.verdict === "excluded" || item.fit.family === "off") continue;
    // A short list beats a full one. Weak matches are never used as filler.
    if (hasProof && (item.fit.band === "weak" || item.fit.band === "unread"))
      continue;
    if (
      item.fit.family === "adjacent" &&
      (adjacent >= ADJACENT_A_DAY || item.fit.band === "stretch")
    )
      continue;
    if ((employers.get(item.opening.employer) ?? 0) >= PER_EMPLOYER) continue;
    // The same title in another city sits on the first card as a link.
    if (titles.has(`${item.opening.employer}|${item.opening.title}`)) continue;
    picked.push(item);
    count(item);
  }
  return picked;
}

export function pendingQuestions(
  list: EvaluatedOpening[],
  answers = listAnswers(),
  hasProof = listProof().some((item) => item.status === "confirmed"),
  matches = listMatches(),
): PendingQuestion[] {
  const found = new Map<string, PendingQuestion>();
  const add = (
    intent: string,
    context: string,
    wording: string | null,
    item: EvaluatedOpening | null,
  ) => {
    const definition = INTENT.get(intent);
    if (!definition) return;
    const saved = answers.find(
      (entry) => entry.intent === intent && entry.context === context,
    );
    if (saved && !saved.stale) return;
    const key = `${intent}|${context}`;
    const entry = found.get(key) ?? {
      intent,
      context,
      label: definition.label,
      help: definition.help,
      unit: definition.unit,
      wordings: [],
      affects: [],
      staleValue: saved?.value ?? null,
    };
    if (wording && !entry.wordings.includes(wording))
      entry.wordings.push(wording);
    if (item && !entry.affects.some((other) => other.id === item.opening.id))
      entry.affects.push({
        id: item.opening.id,
        title: item.opening.title,
        employer: item.opening.employer,
      });
    found.set(key, entry);
  };
  for (const intent of SETUP_INTENTS) add(intent, "", null, null);
  for (const saved of answers)
    if (saved.stale) add(saved.intent, saved.context, null, null);
  for (const item of list) {
    if (item.verdict === "excluded" || item.fit.family === "off") continue;
    if (
      hasProof &&
      item.fit.band === "weak" &&
      item.opening.decision !== "pursue"
    )
      continue;
    for (const check of item.checks)
      if (check.needsAnswer) add(check.needsAnswer, "", check.excerpt, item);
    if (item.opening.decision === "pursue")
      for (const question of item.opening.questions ?? []) {
        const read = readQuestion(
          question.label,
          item.opening.employer,
          item.opening.location,
          matches,
        );
        if (read.intent) add(read.intent, read.context, question.label, item);
      }
  }
  return [...found.values()].sort(
    (a, b) =>
      Number(SETUP_INTENTS.includes(b.intent)) -
        Number(SETUP_INTENTS.includes(a.intent)) ||
      b.affects.length - a.affects.length,
  );
}

export function buildToday(context: Context = readContext()): TodayBrief {
  const day = dayInIndia();
  const now = nowIso();
  const list = evaluateAll(context);
  const onRole = list.filter((item) => item.fit.family !== "off");
  const possible = onRole.filter((item) => item.verdict !== "excluded");
  const submissions = listSubmissions();
  const sent = new Set(
    submissions
      .filter((item) => item.state !== "preparing")
      .map((item) => item.openingId),
  );

  const shownToday = list.filter((item) => item.opening.firstShownOn === day);
  const pool = possible.filter(
    (item) => !item.opening.firstShownOn && !item.opening.decision,
  );
  const hasProof = context.proof.some((item) => item.status === "confirmed");
  const fresh = chooseQueue(
    pool,
    shownToday,
    hasProof ? context.rules.dailyLimit : PREVIEW,
    hasProof,
  );
  // Without proof this is only a preview, so it must not use jobs up.
  inTransaction(() => {
    for (const item of hasProof ? fresh : []) {
      patch("agent_openings", item.opening.id, { first_shown_on: day });
      item.opening.firstShownOn = day;
    }
  });
  const returned = possible.filter(
    (item) =>
      item.opening.decision === "later" &&
      item.opening.laterUntil &&
      item.opening.laterUntil <= day,
  );
  const queue = [
    ...returned,
    ...shownToday.filter(
      (item) => !item.opening.decision && item.verdict !== "excluded",
    ),
    ...fresh,
  ].sort((a, b) => b.priority - a.priority);
  const waiting = list
    .filter(
      (item) =>
        item.opening.decision === "pursue" && !sent.has(item.opening.id),
    )
    .sort((a, b) => b.priority - a.priority);
  const recent = new Date(Date.now() - 3 * 86_400_000).toISOString();
  const changed = possible.filter(
    (item) =>
      (item.opening.changedAt ?? "") > recent &&
      item.opening.firstShownOn &&
      item.opening.firstShownOn !== day &&
      item.opening.decision !== "skip",
  );
  const soon = new Date(Date.now() + 4 * 86_400_000).toISOString();
  const urgent = listInbox().filter(
    (item) =>
      !item.done &&
      ((item.dueAt !== null && item.dueAt < soon) ||
        ["interview", "offer", "assessment"].includes(item.kind)),
  );
  const questions = pendingQuestions(list);
  const sources = listSources();
  const uncertain = submissions.filter((item) => item.state === "uncertain");
  return {
    generatedAt: now,
    queue,
    waiting,
    changed,
    urgent,
    questionCount: questions.length,
    uncertain,
    plan: makePlan({
      urgent: urgent.length,
      uncertain: uncertain.length,
      questions: questions.length,
      queue,
      waiting,
    }),
    scan: scanStatus(),
    setup: {
      answers: SETUP_INTENTS.filter(
        (intent) =>
          !questions.some((item) => item.intent === intent && !item.context),
      ).length,
      proof: listProof().filter((item) => item.status === "confirmed").length,
      sources: sources.length,
    },
    counts: {
      open: possible.length,
      excluded: onRole.length - possible.length,
      offRole: list.length - onRole.length,
      failedSources: sources.filter(
        (item) =>
          item.state === "watching" &&
          ["failed", "suspicious"].includes(item.health),
      ).length,
    },
  };
}

function makePlan(input: {
  urgent: number;
  uncertain: number;
  questions: number;
  queue: EvaluatedOpening[];
  waiting: EvaluatedOpening[];
}): PlanStep[] {
  const steps: PlanStep[] = [];
  let left = 15;
  const add = (step: PlanStep) => {
    if (left < 2) return;
    const minutes = Math.min(step.minutes, left);
    steps.push({ ...step, minutes });
    left -= minutes;
  };
  const some = (count: number, word: string) =>
    `${count} ${word}${count === 1 ? "" : "s"}`;
  if (input.urgent > 0)
    add({
      title: `Handle ${some(input.urgent, "dated email")}`,
      detail: "Deadlines come before new jobs.",
      minutes: 4,
      link: "/inbox",
    });
  if (input.uncertain > 0)
    add({
      title: `Settle ${some(input.uncertain, "unclear application")}`,
      detail: "Check your email before you apply again.",
      minutes: 3,
      link: "/applications",
    });
  if (input.questions > 0)
    add({
      title: `Answer ${some(input.questions, "question")}`,
      detail: "Each answer settles several jobs.",
      minutes: 3,
      link: "/questions",
    });
  if (input.queue.length > 0)
    add({
      title: `Review ${some(input.queue.length, "job")}`,
      detail: "Pursue, save for later, or skip.",
      minutes: Math.min(8, input.queue.length),
      link: "/#queue",
    });
  const next = input.waiting[0];
  if (next)
    add({
      title: `Finish ${next.opening.employer}`,
      detail: next.nextAction,
      minutes: 5,
      link: `/openings/${next.opening.id}`,
    });
  return steps;
}
