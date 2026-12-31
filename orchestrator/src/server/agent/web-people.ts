/**
 * People found by searching the whole web, through your own search engine.
 * LinkedIn itself is never opened: only the title and lines that a search
 * engine already shows are read, and the link is for you.
 */
import { normalizeName } from "./text";

export type Hit = { title: string; url: string; snippet: string };
export type WebSearch = (query: string) => Promise<Hit[]>;
export type WebPerson = {
  name: string;
  about: string;
  why: string;
  hook: string;
  source: { label: string; url: string };
  score: number;
};

const words = (name: string) => normalizeName(name).replace(/ /g, "\\W+");

/**
 * Does this line say the person works there now? A past job, or the name alone
 * among many others, does not count.
 */
export function worksNow(line: string, employer: string): boolean {
  const key = words(employer);
  if (!key) return false;
  const past = new RegExp(
    `\\b(?:ex|former(?:ly)?|previously|past|was|alum(?:ni|na|nus)?)\\b[^.;|·•\\n]{0,50}\\b${key}\\b`,
    "i",
  );
  if (past.test(line)) return false;
  return [
    // "Recruiter at Acme", "SDE @Acme", "Experience: Acme"
    new RegExp(`(?:\\bat|@|\\bexperience:)\\s*${key}\\b`, "i"),
    // "Recruiter | Acme", "Asha Rao - Acme"
    new RegExp(`(?:^|[|·•,–-]\\s*)${key}\\s*(?:$|[|·•,–-])`, "i"),
  ].some((pattern) => pattern.test(line));
}

const isPerson = (name: string) =>
  /^\p{Lu}[\p{L}'’.-]*(?: \p{Lu}[\p{L}'’.-]*){1,3}$/u.test(name);
const tidy = (text: string) =>
  text
    .replace(/\s*[|–-]\s*LinkedIn.*$/i, "")
    .replace(/\S+@\S+\.\S+/g, "")
    .replace(/\+?\d[\d\s-]{8,}\d/g, "")
    .replace(/\s+/g, " ")
    .replace(/\s*\.{3}$/, "…")
    .trim();
const clip = (text: string, most: number) =>
  text.length <= most ? text : `${text.slice(0, most).replace(/\s\S*$/, "")}…`;

