/** Compares a filled form with your saved answers. It reports and never edits. */
import type { FormCheck, SavedAnswer } from "@shared/agent-types";
import type { Page } from "playwright-core";
import { INTENT, PRIVATE, readQuestion } from "./answers";
import type { Matches } from "./matching";
import { type Chat, chat } from "./qwen";

export type FormField = {
  label: string;
  value: string;
  required: boolean;
  type: string;
};
