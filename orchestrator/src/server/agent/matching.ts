/**
 * Form questions in unusual words. The model may point one at an answer you
 * saved. It never writes an answer, and it never sees what you answered.
 */
import type { QwenParts } from "@shared/agent-types";
import { INTENT, INTENTS, readQuestion } from "./answers";
import { type Chat, chat } from "./qwen";
import { readKv, writeKv } from "./store";

