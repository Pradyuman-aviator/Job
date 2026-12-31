/**
 * What the local model read in a posting where the fixed rules found nothing.
 * Each point needs a quote that is really in the posting. A reading can settle
 * a check or raise a doubt. It can never hide a job from you.
 */
import type { EligibilityCheck } from "@shared/agent-types";
import type { Facts } from "./eligibility";
import { wasSeen } from "./qwen";

export type Reading = {
  /** A missing end is open: "by 2028" has no start, "2027 or later" no end. */
  batch: { quote: string; from: number | null; to: number | null } | null;
  degree: { quote: string; anyBranch: boolean } | null;
  years: { quote: string; years: number } | null;
  place: { quote: string; india: boolean } | null;
};

const text = { type: "string" };
// No "null" choice: Qwen took it even right after quoting the year.
const number = { type: "integer" };
export const READING_SCHEMA = {
  type: "object",
  properties: {
    batch_quote: text,
    batch_from: number,
    batch_to: number,
    degree_quote: text,
    degree_rule: {
      type: "string",
      enum: ["any_branch", "computer_science_only", "not_stated"],
    },
    years_quote: text,
    years_minimum: number,
    place_quote: text,
    india_allowed: { type: "string", enum: ["yes", "no", "not_stated"] },
  },
  required: [
    "batch_quote",
    "batch_from",
    "batch_to",
    "degree_quote",
    "degree_rule",
    "years_quote",
    "years_minimum",
    "place_quote",
    "india_allowed",
  ],
};
export type RawReading = {
  batch_quote: string;
  /** 0 when the posting names no graduation year. */
  batch_from: number;
  batch_to: number;
  degree_quote: string;
  degree_rule: string;
  years_quote: string;
  /** -1 when the posting asks for no number of years. */
  years_minimum: number;
  place_quote: string;
  india_allowed: string;
};

export const readingTask = (title: string, description: string) =>
  `Read this job posting and answer four questions about who may apply.
For each quote, copy the whole line or sentence word for word from the posting, never only the number. Use an empty quote "" when the posting does not say it.
1. batch: find the line that says when applicants graduate, and give the first and last year in it. Give one year twice. Use 0 and 0 when no graduation year is named. Internship dates and start dates are not graduation years.
2. degree: find the line about the degree or field of study. "any_branch" when it accepts any degree or stream, or lists "engineering" itself as a field, as in "Computer Science, Engineering or related". "computer_science_only" when it names computer science, IT, software or machine learning and only close technical fields. "not_stated" when there is no such line, or it names only other subjects such as business or design.
3. years: the lowest total years of work experience that is required. Freshers or new graduates welcome means 0. Use -1 when no years of experience are mentioned at all, which is common for internships. Never answer 0 without a line that welcomes freshers, new graduates or "0" years.
4. place: may someone living in India do this job? "yes" when a line puts the work in India or an Indian city, or lets people work from anywhere in the world. "no" when a line puts it in another country or asks for the right to work there. Otherwise "not_stated".

Title: ${title}
Posting:
${description.slice(0, 14_000)}`;

const INDIA =
  /\bindia\b|bengaluru|bangalore|hyderabad|mumbai|pune|gurgaon|gurugram|noida|delhi|chennai|\bapac\b|\basia\b|anywhere|worldwide|global|any (?:country|location)/i;
const ELSEWHERE =
  /united states|\bu\.?s\.?a?\b|,\s?(?:CA|NY|WA|TX|MA|CO|IL|GA|NC|NJ|DC)\b|san francisco|new york|\bnyc\b|seattle|menlo park|palo alto|mountain view|canada|toronto|vancouver|united kingdom|\buk\b|london|europe|\beu\b|\bemea\b|ireland|dublin|germany|berlin|munich|france|paris|spain|netherlands|amsterdam|poland|warsaw|serbia|belgrade|switzerland|zurich|israel|tel aviv|australia|sydney|melbourne|singapore|japan|tokyo|thailand|bangkok|latin america|latam|brazil|mexico|americas?/i;
const STUDY =
  /degree|branch|discipline|stream|\bfield|major|engineer|student|graduat|bachelor|b\.?\s?tech|background/i;
const EARLIER = /\bby\b|before|earlier|no later|until|up to/i;
const LATER = /later|after|onwards?|at least|beyond|\bfrom\b/i;
const OPEN_STUDY =
  /\b(?:any|all|every|regardless|irrespective|no degree|not required)\b|(?<!(?:computer|science|software|data|network|and|&) )\bengineering\b/i;

/** Keeps a point only when its quote is in the posting and supports it. */
export function checkReading(raw: RawReading, posting: string): Reading {
  const quoted = (quote: string) =>
    quote.trim().length >= 6 && wasSeen(posting, quote);
  const says = (quote: string, value: number) =>
    new RegExp(`(?<!\\d)${value}(?!\\d)`).test(quote);
  // "2027/28" names 2028 too.
  const saysYear = (quote: string, year: number) =>
    says(quote, year) ||
    new RegExp(`20\\d\\d\\s?[/–-]\\s?${year % 100}(?!\\d)`).test(quote);
  const years = raw.years_minimum;
  const { batch_quote, degree_quote, years_quote, place_quote } = raw;
  // "By 2028" also takes earlier years, and "2027 or later" later ones.
  const one = raw.batch_from === raw.batch_to;
  const from =
    (one && EARLIER.test(batch_quote) ? null : raw.batch_from) || null;
  const to = (one && LATER.test(batch_quote) ? null : raw.batch_to) || null;
  const named = [from, to].filter((year) => year !== null);
  return {
    batch:
      named.length > 0 &&
      named.every(
        (year) => year >= 2020 && year <= 2039 && saysYear(batch_quote, year),
      ) &&
      (from ?? 0) <= (to ?? 9999) &&
      quoted(batch_quote) &&
      /graduat|batch|class of|pass|degree|stud/i.test(batch_quote)
        ? { quote: batch_quote, from, to }
        : null,
    degree:
      raw.degree_rule !== "not_stated" &&
      quoted(degree_quote) &&
      STUDY.test(degree_quote) &&
      (raw.degree_rule === "any_branch"
        ? OPEN_STUDY.test(degree_quote)
        : /computer|software|\bcse?\b|\bit\b/i.test(degree_quote))
        ? { quote: degree_quote, anyBranch: raw.degree_rule === "any_branch" }
        : null,
    years:
      years >= 0 &&
      years <= 20 &&
      quoted(years_quote) &&
      (years === 0
        ? /fresher|no (?:prior |previous )?(?:work )?experience|new grad|recent graduate|\b0\b/i.test(
            years_quote,
          )
        : says(years_quote, years) && /year|yr/i.test(years_quote))
        ? { quote: years_quote, years }
        : null,
    place:
      raw.india_allowed !== "not_stated" &&
      quoted(place_quote) &&
      (raw.india_allowed === "yes"
        ? INDIA.test(place_quote)
        : ELSEWHERE.test(place_quote) && !INDIA.test(place_quote))
        ? { quote: place_quote, india: raw.india_allowed === "yes" }
        : null,
  };
}

/** Rules that already reached an answer from the posting are left alone. */
const isOpen = (item: EligibilityCheck) =>
  item.resolveBy === "employer" &&
  (item.state === "missing" || item.state === "conflict");
const READABLE = ["gradBatch", "degree", "experience", "location"];
export const isUnclear = (checks: EligibilityCheck[]) =>
  checks.some((item) => READABLE.includes(item.key) && isOpen(item));

export function applyReading(
  checks: EligibilityCheck[],
  reading: Reading | undefined,
  facts: Facts,
  maxYears: number,
): EligibilityCheck[] {
  if (!reading) return checks;
  return checks.map((item) => {
    if (!isOpen(item)) return item;
    const settle = (ok: boolean, detail: string, quote: string) => ({
      ...item,
      state: ok ? ("satisfied" as const) : ("conflict" as const),
      detail: `Qwen read: ${detail}`,
      excerpt: quote,
      resolveBy: ok ? ("nobody" as const) : ("employer" as const),
    });
    const { batch, degree, years, place } = reading;
    if (item.key === "gradBatch" && batch) {
      const said =
        batch.from === null
          ? `${batch.to} or earlier`
          : batch.to === null
            ? `${batch.from} or later`
            : [...new Set([batch.from, batch.to])].join(" to ");
      if (!facts.gradMonth)
        return {
          ...item,
          detail: `Qwen read: asks for ${said} graduates.`,
          excerpt: batch.quote,
          resolveBy: "you",
          needsAnswer: "grad_month",
        };
      const mine = Number(facts.gradMonth.slice(0, 4));
      return settle(
        mine >= (batch.from ?? 0) && mine <= (batch.to ?? 9999),
        `asks for ${said} graduates. You graduate in ${mine}.`,
        batch.quote,
      );
    }
    if (item.key === "degree" && degree) {
      if (degree.anyBranch)
        return settle(true, "open to other branches.", degree.quote);
      if (item.state === "missing")
        return settle(
          /computer|software|information tech/i.test(facts.branch ?? ""),
          "asks for a computer science branch.",
          degree.quote,
        );
    }
    if (item.key === "experience" && years && item.state === "missing")
      return settle(
        years.years <= maxYears,
        years.years === 0
          ? "open to freshers."
          : `asks for ${years.years}+ years. Your rule allows up to ${maxYears}.`,
        years.quote,
      );
    if (item.key === "location" && place)
      return settle(
        place.india,
        place.india ? "open to India." : "limited to another country.",
        place.quote,
      );
    return item;
  });
}
