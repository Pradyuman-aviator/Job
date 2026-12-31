/**
 * Keeps tailored resume text inside what the resume already says.
 *
 * The model is told not to invent anything, but small models still copy the
 * job's wording into the resume. So its answer is checked here, in code: a
 * skill, title or sentence the resume does not back up is taken out.
 */
import { skillsIn } from "@server/agent/fit";
import { sentences } from "@server/agent/text";
import type { ResumeProfile } from "@shared/types";
import { stripHtmlTags } from "@shared/utils/string";

type Skill = { name: string; keywords: string[] };
type Tailored = { summary: string; headline: string; skills: Skill[] };

/** Ordinary words that claim nothing on their own. */
const COMMON = new Set(
  "the and for that with from this have has had was were are who whom which while when where what how can will would into through across over under about after before during within between both each more most some any all new one two also than then them their they his her its your our you not but use used using via per as well such including include included experience work worked working build building built create created creating develop developed developing development make made help helped helping team teams project projects role roles background focus focused based interested seeking looking".split(
    " ",
  ),
);

/** Praise nobody can check. It stays only if the resume says it. */
const PRAISE =
  /\b(proven|track record|expert(?:ise)?|extensive|strong|deep|seasoned|aptitude|proficien\w+|skilled|master(?:y|ed)|advanced|exceptional|excellent|experienced|specialist|thorough|solid|in-depth|hands-on)\b/gi;

const YEARS =
  /\b(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|several|many|multiple)\+?\s+years?\b/gi;

/** Two spellings of one skill. */
const ALIASES: Record<string, string> = {
  reactjs: "react",
  nodejs: "node",
  vuejs: "vue",
  js: "javascript",
  ts: "typescript",
  k8s: "kubernetes",
  postgres: "postgresql",
  sklearn: "scikit learn",
  ml: "machine learning",
  nlp: "natural language processing",
};

/** Category names that only group skills. */
const PLAIN_CATEGORY =
  /^(?:(?:programming |technical |other |core )?(?:languages?|skills|tools?|frameworks?|libraries|technologies|platforms?|databases?)(?:(?:,| and| &|\/) ?(?:languages?|skills|tools?|frameworks?|libraries|technologies|platforms?|databases?))*)$/i;

const stem = (word: string) =>
  word.length > 4 ? word.replace(/(?:ing|ed|es|s)$/, "") : word;

const rawTokens = (text: string): string[] =>
  text
    .replace(/(\w)\.(?=[a-z]{2}\b)/gi, "$1")
    .match(/[\p{L}\p{N}][\p{L}\p{N}+#&]*/gu) ?? [];

const tokens = (text: string): string[] =>
  rawTokens(text).flatMap((token) => {
    const lower = token.toLowerCase();
    return (ALIASES[lower] ?? lower).split(" ").map(stem);
  });

const phrase = (text: string) => ` ${tokens(text).join(" ")} `;
const plain = (text?: string | null) => stripHtmlTags(text ?? "").trim();

const SKIP = new Set(
  "id url href icon website picture image visible hidden level columns options".split(
    " ",
  ),
);

/** Every line the resume shows. Hidden entries do not count. */
function textOf(value: unknown): string {
  if (typeof value === "string") return `${plain(value)}\n`;
  if (Array.isArray(value)) return value.map(textOf).join("");
  if (!value || typeof value !== "object") return "";
  const record = value as Record<string, unknown>;
  if (record.hidden === true || record.visible === false) return "";
  return Object.entries(record)
    .filter(([key]) => !SKIP.has(key))
    .map(([, child]) => textOf(child))
    .join("");
}

function isKnown(word: string, known: Set<string>): boolean {
  if (known.has(word)) return true;
  // "engineer" and "engineering", "recommend" and "recommendation".
  if (word.length < 6) return false;
  const start = word.slice(0, Math.max(6, word.length - 4));
  for (const other of known) if (other.startsWith(start)) return true;
  return false;
}

/** The titles the resume gives this person, newest first. */
export function resumeTitles(profile: ResumeProfile): string[] {
  const titles = [
    profile.basics?.headline,
    profile.basics?.label,
    ...(profile.sections?.experience?.items ?? [])
      .filter((item) => item.visible !== false)
      .map((item) => item.position),
  ].map(plain);
  return [...new Set(titles.filter(Boolean))];
}

function honestHeadline(headline: string, profile: ResumeProfile): string {
  const titles = resumeTitles(profile);
  return (
    titles.find((title) => phrase(title) === phrase(headline)) ??
    titles[0] ??
    ""
  );
}

function honestSkills(skills: Skill[], profile: ResumeProfile, text: string) {
  const own = (profile.sections?.skills?.items ?? [])
    .filter((item) => item.visible !== false)
    .map((item) => ({ name: item.name, keywords: item.keywords ?? [] }));
  const listed = phrase(
    own.flatMap((item) => [item.name, ...item.keywords]).join(" | "),
  );
  const said = phrase(text);
  // "Go", "R" or "Excel" as a skill is not the everyday word "go" or "excel".
  const names = new Set(
    rawTokens(text)
      .filter((token) => /\p{Lu}/u.test(token))
      .flatMap((token) => tokens(token)),
  );
  const isBacked = (keyword: string) => {
    const wanted = phrase(keyword);
    if (!wanted.trim()) return false;
    if (listed.includes(wanted)) return true;
    if (!said.includes(wanted)) return false;
    const [first, second] = wanted.trim().split(" ");
    return second !== undefined || first.length > 5 || names.has(first);
  };

  const kept: Skill[] = [];
  const seen = new Set<string>();
  for (const skill of skills) {
    const keywords = skill.keywords.filter((keyword) => {
      const key = phrase(keyword);
      if (seen.has(key) || !isBacked(keyword)) return false;
      seen.add(key);
      return true;
    });
    if (keywords.length === 0) continue;
    const name =
      PLAIN_CATEGORY.test(skill.name.trim()) || isBacked(skill.name)
        ? skill.name
        : (own.find((item) =>
            item.keywords.some((word) => phrase(word) === phrase(keywords[0])),
          )?.name ?? "Skills");
    const group = kept.find((item) => item.name === name);
    if (group) group.keywords.push(...keywords);
    else kept.push({ name, keywords });
  }
  // An empty list would wipe the skills section, so the person's own one stays.
  return kept.length > 0 ? kept : own;
}

function honestSummary(
  summary: string,
  profile: ResumeProfile,
  text: string,
  jobDescription: string,
): string {
  const known = new Set(tokens(text));
  const said = phrase(text);
  const lower = text.toLowerCase();
  const wanted = new Set(tokens(jobDescription));
  const ownSkills = new Set(skillsIn(text));
  const entries = [
    ...(profile.sections?.experience?.items ?? []).map((item) => ({
      name: plain(item.company),
      item,
    })),
    ...(profile.sections?.projects?.items ?? []).map((item) => ({
      name: plain(item.name),
      item,
    })),
  ].filter(({ name }) => name.length > 2);

  const isBacked = (sentence: string) => {
    if (skillsIn(sentence).some((skill) => !ownSkills.has(skill))) return false;
    for (const pattern of [PRAISE, YEARS])
      for (const [match] of sentence.matchAll(pattern))
        if (!lower.includes(match.toLowerCase())) return false;

    const named = entries.filter(({ name }) => sentence.includes(name));
    // What was done at one place must not be credited to another.
    const place =
      named.length > 0
        ? new Set(
            tokens(
              named.map(({ item }) => textOf(item)).join(" ") +
                textOf(profile.basics),
            ),
          )
        : null;
    return rawTokens(sentence).every((token, index) => {
      if (COMMON.has(token.toLowerCase())) return true;
      const words = tokens(token);
      if (words.length > 1) return said.includes(` ${words.join(" ")} `);
      const [word] = words;
      if (/\d/.test(token)) return known.has(word);
      if (word.length < 3 && !/\p{Lu}/u.test(token)) return true;
      if (isKnown(word, known)) return !place || isKnown(word, place);
      const isName = /\p{Lu}/u.test(index === 0 ? token.slice(1) : token);
      return !isName && !wanted.has(word);
    });
  };

  const kept = sentences(summary).filter(isBacked).join(" ");
  return (
    kept ||
    plain(profile.basics?.summary) ||
    plain(profile.sections?.summary?.content)
  );
}

/**
 * Returns the tailored text with everything the resume does not back up
 * removed. A field with nothing left falls back to the resume's own text.
 */
export function keepToResume(
  tailored: Tailored,
  profile: ResumeProfile,
  jobDescription: string,
): Tailored {
  const { basics, sections } = profile;
  const text = textOf({
    basics: { ...basics, email: "", phone: "" },
    sections,
  });
  return {
    headline: honestHeadline(tailored.headline, profile),
    summary: honestSummary(tailored.summary, profile, text, jobDescription),
    skills: honestSkills(tailored.skills, profile, text),
  };
}
