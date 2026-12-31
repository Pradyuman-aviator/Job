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
