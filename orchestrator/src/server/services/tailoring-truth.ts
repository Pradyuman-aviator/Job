/**
 * Keeps tailored resume text inside what the resume already says.
 *
 * The model is told not to invent anything, but small models still copy the
 * job's wording into the resume. So its answer is checked here, in code: a
 * skill, title or sentence the resume does not back up is taken out. Cover
 * letters and chat replies go through the same check.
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

/** Extra words a letter needs to join facts together. They claim nothing. */
const GLUE = new Set(
  "i my me mine we am is as at by in of on to or an a it be do did so no up there here these those where then through because while during later first second main several part parts way thing things job jobs task tasks like same own together mainly currently recently previously earlier there's responsible involved included position company".split(
    " ",
  ),
);

/** Praise and feelings nobody can check. They stay only if the resume says so. */
const PRAISE =
  /\b(passionate|excited|eager|thrilled|enthusiastic|proven|track record|expert(?:ise)?|extensive|strong|deep|seasoned|aptitude|proficien\w+|skilled|master(?:y|ed)|advanced|exceptional|excellent|experienced|specialist|thorough|solid|in-depth|hands-on)\b/gi;

const YEARS =
  /\b(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|several|many|multiple)\+?\s+years?\b/gi;

/** Standing a person earns. The resume must claim the same kind itself. */
const STANDING = [
  // Leading people, which is more than managing a database.
  /\b(?:led|lead(?:s|ing)?|manag\w+|supervis\w+|mentor\w*|head(?:ed|ing)|direct(?:ed|ing)|over(?:saw|see\w*)|coach\w*)\b(?:\W+\w+){0,4}?\W+(?:teams?|engineers?|developers?|people|students?|interns?|members?|staff|volunteers?|juniors?)\b/i,
  /\b(?:led|lead(?:s|ing)?|leaders?(?:hip)?|spearhead\w*|headed)\b/i,
  /\b(?:mentor\w*|supervis\w+)\b/i,
  /\b(?:found(?:ed|er)|co-?found\w+)\b/i,
  /\b(?:won|winner|winning|award\w*|prizes?|ranked)\b/i,
  /\b(?:certified|certifi\w+|licen[cs]ed)\b/i,
  /\b(?:publish\w*|patent\w*)\b/i,
];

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
    // "TPUs" is more than one "TPU".
    .replace(/\b(\p{Lu}{2,})s\b/gu, "$1")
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

/** Says why the resume does not back a sentence, or null when it does. */
export type SentenceCheck = (sentence: string) => string | null;

/** Everything the resume says, without contact details. */
const resumeText = ({ basics, sections }: ResumeProfile): string =>
  textOf({ basics: { ...basics, email: "", phone: "" }, sections });

/**
 * Checks one sentence at a time.
 * - `resume`: a summary, which may use ordinary words of its own.
 * - `reply`: the same for text in the first person.
 * - `letter`: every word that means something must come from the resume, and
 *   from one place in it.
 */
export function sentenceChecker(
  profile: ResumeProfile,
  jobDescription: string,
  mode: "resume" | "reply" | "letter" = "resume",
  /** Facts the person typed elsewhere, such as in the chat. */
  also = "",
): SentenceCheck {
  const text = `${resumeText(profile)}\n${also}`;
  const known = new Set(tokens(text));
  const said = phrase(text);
  const lower = text.toLowerCase();
  const wanted = new Set(tokens(jobDescription));
  const ownSkills = new Set(skillsIn(text));
  const { experience, projects, ...others } = profile.sections ?? {};
  const entries = [
    ...(experience?.items ?? []).map((item) => ({
      name: plain(item.company),
      item,
    })),
    ...(projects?.items ?? []).map((item) => ({
      name: plain(item.name),
      item,
    })),
  ]
    .filter(({ name }) => name.length > 2)
    .map(({ name, item }) => ({ name, text: `${textOf(item)}\n${also}` }));
  const about = `${textOf({ ...profile.basics, email: "", phone: "" })}\n${also}`;
  const free = (token: string) => {
    const word = token.toLowerCase();
    return COMMON.has(word) || (mode !== "resume" && GLUE.has(word));
  };
  const notSaid = (words: string) => `Your resume does not say “${words}”.`;

  return (sentence) => {
    const skill = skillsIn(sentence).find((name) => !ownSkills.has(name));
    if (skill) return `Your resume does not mention ${skill}.`;
    for (const pattern of [PRAISE, YEARS])
      for (const [match] of sentence.matchAll(pattern))
        if (!lower.includes(match.toLowerCase())) return notSaid(match);

    const named = entries.filter(({ name }) => sentence.includes(name));
    // What was done at one place must not be credited to another.
    const placeText = named.map((entry) => entry.text).join("\n");
    for (const pattern of STANDING) {
      const claim = sentence.match(pattern);
      if (claim && !pattern.test(named.length > 0 ? placeText : text))
        return notSaid(claim[0]);
    }

    const words: string[] = [];
    for (const [index, token] of rawTokens(sentence).entries()) {
      if (free(token)) continue;
      const parts = tokens(token);
      if (parts.length > 1) {
        if (!said.includes(` ${parts.join(" ")} `)) return notSaid(token);
        continue;
      }
      const [word] = parts;
      const isNumber = /\d/.test(token);
      if (!isNumber && word.length < 3 && !/\p{Lu}/u.test(token)) continue;
      if (isNumber ? known.has(word) : isKnown(word, known)) {
        words.push(word);
        continue;
      }
      const isName = /\p{Lu}/u.test(index === 0 ? token.slice(1) : token);
      if (mode === "letter" || isNumber || isName || wanted.has(word))
        return notSaid(token);
    }

    const covers = (source: string) => {
      const place = new Set(tokens(source));
      return words.every((word) => isKnown(word, place));
    };
    if (named.length > 0) {
      const names = named.map(({ name }) => name).join(" ");
      const fits =
        mode === "letter"
          ? named.every((entry) => covers(`${entry.text}\n${names}`))
          : covers(`${placeText}\n${about}`);
      return fits ? null : `Your resume does not say this about ${names}.`;
    }
    // Facts from two places must not be joined into a third.
    if (
      mode === "letter" &&
      ![`${about}\n${textOf(others)}`, ...entries.map((e) => e.text)].some(
        covers,
      )
    )
      return "Your resume does not say this in one place.";
    return null;
  };
}

function honestSummary(
  summary: string,
  profile: ResumeProfile,
  jobDescription: string,
): string {
  const check = sentenceChecker(profile, jobDescription);
  const kept = sentences(summary)
    .filter((sentence) => check(sentence) === null)
    .join(" ");
  return (
    kept ||
    plain(profile.basics?.summary) ||
    plain(profile.sections?.summary?.content)
  );
}

export type LeftOut = { sentence: string; reason: string };

/** Text meant for an employer, by what was asked for or how it reads. */
const TO_SEND =
  /\b(?:cover|letter|message|e-?mail|linkedin|bio|intro\w*|statement|pitch|answer|reply|write|draft)\b/i;
const GREETING = /^\W*(?:dear|hi|hello|to whom)\b[^\n]{0,60}[,:]\W*$/im;
/** Politeness, and the assistant talking about its own work. */
const POLITE =
  /^\W*(?:thank|thanks|please|let me know|here(?:'s| is)|(?:sincerely|regards|best|yours|kind regards)\b|i (?:am|'m) (?:writing|applying)|i(?:'m| am| would be|'d be) (?:happy|glad)|i (?:look forward|would welcome|hope|can (?:also )?(?:help|adjust|rewrite|shorten|make)|(?:have |'ve )?(?:written|drafted|kept|left)))/i;
const ABOUT_ME = /\b(?:I|I'm|I've|[Mm]y|[Mm]e|[Ww]e|[Oo]ur)\b/;
const VOUCH = /^\W*note\b.*\b(?:resume|profile|information|facts?)\b/i;

/**
 * Takes claims the resume does not back out of a reply that will be sent to an
 * employer. Advice and plain questions are left as they are.
 */
export function keepReplyToResume(
  reply: string,
  request: string,
  profile: ResumeProfile,
  jobDescription: string,
  also = "",
): { text: string; removed: LeftOut[] } {
  const isLetter = GREETING.test(reply);
  if (!isLetter && !TO_SEND.test(request)) return { text: reply, removed: [] };
  const check = sentenceChecker(profile, jobDescription, "reply", also);
  const places = [
    ...(profile.sections?.experience?.items ?? []).map((item) => item.company),
    ...(profile.sections?.projects?.items ?? []).map((item) => item.name),
  ]
    .map(plain)
    .filter((name) => name.length > 2);
  const removed: LeftOut[] = [];
  const lines = reply.split("\n").flatMap((line) => {
    if (!line.trim()) return [line];
    if (VOUCH.test(line)) return [];
    const [, start, label, rest] = line.match(
      /^(\s*(?:[-*•]\s+|\d+\.\s+)?)(\*\*[^*]{2,60}\*\*:?\s*)?(.*)$/,
    ) ?? ["", "", "", line];
    const kept = sentences(rest).filter((sentence) => {
      const claims =
        ABOUT_ME.test(sentence) ||
        places.some((name) => sentence.includes(name)) ||
        [PRAISE, ...STANDING].some((pattern) => sentence.search(pattern) >= 0);
      if (!claims) return true;
      const reason = check(sentence);
      if (reason === null) return true;
      // "I am applying for..." names the job, which is not a claim about you.
      if (
        POLITE.test(sentence) &&
        !/\b(?:experience|background|skills?|years?|with my|having)\b/i.test(
          sentence,
        ) &&
        sentence.search(PRAISE) < 0
      )
        return true;
      removed.push({ sentence, reason });
      return false;
    });
    if (kept.length === 0) return rest.trim() ? [] : [line];
    const title =
      label && check(label.replace(/[*:]/g, "")) === null ? label : "";
    return [`${start}${title}${kept.join(" ")}`];
  });
  return {
    text: lines
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .replace(/(?:\n+(?:-{3,}|\*{3,}))+\s*$/, "")
      .trim(),
    removed,
  };
}

/** The checked reply, followed by what was left out and why. */
export function honestReply(
  ...input: Parameters<typeof keepReplyToResume>
): string {
  const [reply, , profile] = input;
  // Nothing to compare with. Deleting the whole reply would help nobody.
  if (!resumeText(profile).trim())
    return GREETING.test(reply)
      ? `${reply}\n\n---\n\nNo resume is loaded, so nothing above was checked. Read every line before you send it.`
      : reply;
  const { text, removed } = keepReplyToResume(...input);
  if (removed.length === 0) return text;
  return [
    text,
    "---",
    "**Left out, because your resume does not back it up:**",
    removed
      .map(({ sentence, reason }) => `- “${sentence}” ${reason}`)
      .join("\n"),
  ]
    .filter(Boolean)
    .join("\n\n");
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
  return {
    headline: honestHeadline(tailored.headline, profile),
    summary: honestSummary(tailored.summary, profile, jobDescription),
    skills: honestSkills(tailored.skills, profile, resumeText(profile)),
  };
}
