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
import { listProof } from "./proof";
import { listSources, scanStatus } from "./scan";
import { inTransaction, nowIso, patch } from "./store";
import { listSubmissions } from "./submissions";

/** Calendar day in India, so the list does not change at 5:30 in the morning. */
export const dayInIndia = (at = new Date()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(at);

const PER_EMPLOYER = 2;
const ADJACENT_A_DAY = 2;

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
