/**
 * Fills a form in a visible Chrome window with answers you approved. It
 * never signs in, never solves a CAPTCHA and never presses Submit.
 */
import { join } from "node:path";
import { getDataDir } from "@server/config/dataDir";
import type {
  FormCheck,
  Opening,
  QwenParts,
  SavedAnswer,
} from "@shared/agent-types";
import type { BrowserContext, Page } from "playwright-core";
import { INTENT, readQuestion } from "./answers";
import { checkForm, readFields } from "./form-check";
import { listMatches, type Matches, matchQuestions } from "./matching";
import { chat } from "./qwen";
import { readKv } from "./store";

export const FORM_HOSTS =
  /^(job-boards(\.eu)?\.greenhouse\.io|boards(\.eu)?\.greenhouse\.io|jobs(\.eu)?\.lever\.co|jobs\.ashbyhq\.com)$/;

export type FillReport = {
  filled: string[];
  left: Array<{ label: string; reason: string }>;
  check?: FormCheck;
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
  matches: Matches = {},
): Promise<FillReport> {
  const report: FillReport = { filled: [], left: [] };
  const fields = page.locator(
    "input:not([type=hidden]):not([type=submit]):not([type=button]):not([type=search]), textarea, select",
  );
  const total = Math.min(await fields.count(), 120);
  let choices = 0;
  for (let i = 0; i < total; i += 1) {
    const field = fields.nth(i);
    if (!(await field.isVisible().catch(() => false))) continue;
    const info = await field.evaluate((node) => {
      const input = node as HTMLInputElement;
      const linked = input.labels?.[0]?.innerText;
      const by = input
        .getAttribute("aria-labelledby")
        ?.split(/\s+/)
        .map((id) => document.getElementById(id)?.innerText ?? "")
        .join(" ");
      return {
        label: (
          linked ||
          by ||
          input.getAttribute("aria-label") ||
          input.placeholder ||
          input.name ||
          ""
        )
          .replace(/[*✱]/g, "")
          .replace(/\s+/g, " ")
          .trim(),
        type: input.type,
        tag: input.tagName,
        value: input.value,
        combo: input.getAttribute("role") === "combobox",
      };
    });
    if (!info.label) continue;
    // Lever gives custom questions a field name such as cards[…][field0].
    if (/^cards\[/.test(info.label)) info.label = "A question on the form";
    const skip = (reason: string) =>
      report.left.push({ label: info.label, reason });
    if (info.type === "file") {
      skip("Attach the file yourself");
      continue;
    }
    // Forms label every "Yes" and "No" separately. One line for all is enough.
    if (info.type === "checkbox" || info.type === "radio") {
      choices += 1;
      continue;
    }
    if (info.type === "password") {
      skip("Never typed by this app");
      continue;
    }
    const read = readQuestion(info.label, employer, location, matches);
    if (read.personal || read.consent) {
      skip("Private or consent question");
      continue;
    }
    if (!read.intent && /^(full )?name$/i.test(info.label)) {
      const names = ["first_name", "last_name"].map(
        (intent) =>
          answers.find((item) => item.intent === intent && !item.stale)?.value,
      );
      if (names.every(Boolean) && !info.value) {
        await field.fill(names.join(" "));
        report.filled.push(info.label);
      } else skip("No saved answer");
      continue;
    }
    const saved = answers.find(
      (item) =>
        item.intent === read.intent &&
        item.context === read.context &&
        !item.stale,
    );
    if (!saved) skip("No saved answer");
    else if (info.value) skip("Already filled");
    else if (!PLAIN.has(saved.intent) || INTENT.get(saved.intent)?.sensitive)
      skip(
        `Your saved answer is ${saved.value}. Check it and type it yourself`,
      );
    else if (info.tag === "SELECT" || info.combo) skip(`Choose ${saved.value}`);
    else {
      await field.fill(saved.value);
      report.filled.push(
        read.guessed ? `${info.label} (matched by Qwen)` : info.label,
      );
    }
  }
  if (choices > 0)
    report.left.push({
      label: "Tick boxes and choices",
      reason: "Yours to choose",
    });
  return report;
}

let browser: BrowserContext | null = null;
/** Forms still open in the Chrome window, by job. */
const open = new Map<string, Page>();

/** With this part switched off, only the fixed rules check the form. */
const checker = () =>
  readKv<Partial<QwenParts>>("qwen_parts", {}).check === false ? null : chat;

type Job = Pick<Opening, "id" | "title" | "employer" | "location" | "applyUrl">;

export async function openAndFill(
  job: Job,
  answers: SavedAnswer[],
): Promise<FillReport> {
  const url = job.applyUrl;
  if (!FORM_HOSTS.test(new URL(url).hostname))
    throw new Error(
      "Form filling works on Greenhouse, Lever and Ashby forms. Use the answer sheet here.",
    );
  if (!browser) {
    const { chromium } = await import("playwright-core");
    // A separate profile, so your own Chrome and its passwords stay untouched.
    browser = await chromium.launchPersistentContext(
      join(getDataDir(), "browser-profile"),
      {
        channel: "chrome",
        headless: false,
        viewport: null,
      },
    );
    browser.on("close", () => {
      browser = null;
      open.clear();
    });
  }
  const page = await browser.newPage();
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45_000 });
  await page
    .locator("input:visible")
    .first()
    .waitFor({ timeout: 15_000 })
    .catch(() => undefined);
  if (!FORM_HOSTS.test(new URL(page.url()).hostname))
    throw new Error(
      "The employer moved this form to another site. The page is open for you to finish.",
    );
  open.set(job.id, page);
  page.on("close", () => open.get(job.id) === page && open.delete(job.id));
  const labels = (await readFields(page)).map((field) => field.label);
  await matchQuestions(labels).catch(() => undefined);
  const report = await fillPage(
    page,
    answers,
    job.employer,
    job.location,
    listMatches(),
  );
  report.check = await checkForm(
    await readFields(page),
    answers,
    job,
    listMatches(),
    checker(),
  );
  return report;
}

/** Reads the form again after you finished it. Nothing on it is changed. */
export async function checkOpenForm(
  job: Job,
  answers: SavedAnswer[],
): Promise<FormCheck> {
  const page = open.get(job.id);
  if (!page || page.isClosed())
    throw new Error("The form is not open. Fill it from here first.");
  if (!FORM_HOSTS.test(new URL(page.url()).hostname))
    throw new Error("That window has moved to another site.");
  return checkForm(
    await readFields(page),
    answers,
    job,
    listMatches(),
    checker(),
  );
}
