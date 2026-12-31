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

