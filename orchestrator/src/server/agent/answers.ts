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

