/**
 * Fills a form in a visible Chrome window with answers you approved. It
 * never signs in, never solves a CAPTCHA and never presses Submit.
 */
import { join } from "node:path";
import { getDataDir } from "@server/config/dataDir";
import type { SavedAnswer } from "@shared/agent-types";
import type { BrowserContext, Page } from "playwright-core";
import { INTENT, readQuestion } from "./answers";

export const FORM_HOSTS =
  /^(job-boards(\.eu)?\.greenhouse\.io|boards(\.eu)?\.greenhouse\.io|jobs(\.eu)?\.lever\.co|jobs\.ashbyhq\.com)$/;

export type FillReport = {
  filled: string[];
  left: Array<{ label: string; reason: string }>;
};

/** Only these answers are typed without a second look. */
const PLAIN = new Set([
  "first_name",
  "last_name",
  "email",
  "phone",
  "linkedin",
  "github",
  "portfolio",
  "degree",
  "branch",
  "cgpa",
  "heard_from",
]);

export async function fillPage(
  page: Page,
  answers: SavedAnswer[],
  employer: string,
  location: string,
): Promise<FillReport> {
  const report: FillReport = { filled: [], left: [] };
  const fields = page.locator(
    "input:not([type=hidden]):not([type=submit]):not([type=button]):not([type=search]), textarea, select",
  );
