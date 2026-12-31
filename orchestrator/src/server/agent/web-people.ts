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

export const HIRES =
  /\b(?:recruit\w*|talent|hiring|human resources|hr|people (?:ops|operations|partner))\b/i;
const REFERS =
  /\b(?:(?:happy|glad|open|willing|able) to refer|(?:can|will|i'?ll) refer|for (?:a )?referral|referral|refer you)\b/i;

/** One LinkedIn search result, or null when it does not prove enough. */
export function readLinkedInHit(
  hit: Hit,
  employer: string,
  need: (line: string) => number = () => 0,
): WebPerson | null {
  let link: URL;
  try {
    link = new URL(hit.url);
  } catch {
    return null;
  }
  if (!/(?:^|\.)linkedin\.com$/.test(link.hostname)) return null;
  const url = `https://www.linkedin.com${link.pathname}`;
  if (link.pathname.startsWith("/in/")) {
    const [name = "", ...rest] = tidy(hit.title).split(/\s+[-–|]\s+/);
    const about = rest.join(", ");
    const lines = [about, ...hit.snippet.split(/\s+[·•]\s+/)];
    if (!isPerson(name) || !lines.some((line) => worksNow(line, employer)))
      return null;
    if (lines.some((line) => leftThere(line, employer))) return null;
    const role = clip(tidy(about || lines[1] || ""), 140);
    const hires = HIRES.test(role);
    return {
      name,
      about: role,
      why: `Their LinkedIn line names ${employer}${hires ? ", and they work in hiring" : ""}. Seen in a web search, so check the profile`,
      hook: "your LinkedIn profile",
      source: { label: "LinkedIn profile", url },
      score: (hires ? 9 : 4) + need(role),
    };
  }
  if (link.pathname.startsWith("/posts/")) {
    const by = tidy(hit.title).match(/^(.{3,60}?)(?: on LinkedIn|['’]s Post)/);
    const name = by?.[1] ?? "";
    const said = `${tidy(hit.title)} ${hit.snippet}`;
    if (
      !isPerson(name) ||
      !REFERS.test(said) ||
      !new RegExp(`\\b${words(employer)}\\b`, "i").test(said)
    )
      return null;
    return {
      name,
      about: "",
      why: `Posted about hiring or referrals at ${employer}. The post may be old, so check its date and where they work`,
      hook: `your LinkedIn post about ${employer}`,
      source: { label: "Their LinkedIn post", url },
      score: 7 + need(said),
    };
  }
  return null;
}
const leftThere = (line: string, employer: string) =>
  new RegExp(
    `\\b(?:ex|former(?:ly)?|previously)\\b[\\s:-]*${words(employer)}\\b`,
    "i",
  ).test(line);

/** What to ask the search engine. Only the employer and the job are in it. */
export function peopleQueries(employer: string, title: string): string[] {
  const role = title
    .replace(/\([^)]*\)/g, " ")
    .replace(/\b(?:intern(?:ship)?|trainee|junior|senior|\d+)\b/gi, " ")
    .replace(/[^\p{L}+#. ]/gu, " ")
    .trim()
    .split(/\s+/)
    .slice(0, 3)
    .join(" ");
  const quoted = `"${employer.replace(/"/g, "")}"`;
  return [
    `${quoted} recruiter "talent acquisition" India site:linkedin.com/in`,
    `"at ${employer.replace(/"/g, "")}" ${role || "engineer"} India site:linkedin.com/in`,
    `${quoted} hiring referral "refer" ${role} site:linkedin.com/posts`,
    `${quoted} ${role || "engineer"} "I work at" OR "engineer at" blog -site:linkedin.com`,
  ].map((query) => query.replace(/\s+/g, " ").trim());
}
