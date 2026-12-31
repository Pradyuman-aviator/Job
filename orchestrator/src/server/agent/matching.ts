/**
 * Form questions in unusual words. The model may point one at an answer you
 * saved. It never writes an answer, and it never sees what you answered.
 */
import type { QwenParts } from "@shared/agent-types";
import { INTENT, INTENTS, readQuestion } from "./answers";
import { type Chat, chat } from "./qwen";
import { readKv, writeKv } from "./store";

const KEY = "question_matches";
const NONE = "none";
export type Matches = Record<string, string>;
export const listMatches = (): Matches =>
  readKv<Partial<QwenParts>>("qwen_parts", {}).match === false
    ? {}
    : readKv<Matches>(KEY, {});

