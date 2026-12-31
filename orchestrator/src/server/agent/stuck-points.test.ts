// @vitest-environment node
import type { SavedAnswer } from "@shared/agent-types";
import { describe, expect, it, vi } from "vitest";
import { buildSheet, readQuestion } from "./answers";
import { checkEligibility, type Facts, verdictOf } from "./eligibility";
import { checkForm, type FormField } from "./form-check";
import { isSafeMatch } from "./matching";
import type { Chat } from "./qwen";
import {
  applyReading,
  checkReading,
  isUnclear,
  type RawReading,
} from "./reading";
import { DEFAULT_RULES } from "./store";

