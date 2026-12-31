/**
 * India-aware eligibility. Reads the posting with fixed patterns, quotes the
 * words it relied on, and keeps "not stated" separate from "not allowed".
 * Technical skill is never used as evidence of eligibility.
 */
import type {
  AgentRules,
  CheckKey,
  CheckState,
  EligibilityCheck,
  Verdict,
} from "@shared/agent-types";
import { excerptAt } from "./text";

export type Facts = {
  /** YYYY-MM */ gradMonth: string | null;
  degree: string | null;
  branch: string | null;
  cgpa: number | null;
  cgpaScale: number | null;
  backlogs: number | null;
  availableFrom: string | null;
  fullTime: string | null;
  cities: string[];
  relocate: string | null;
  stipendMin: number | null;
  ctcMin: number | null;
  noc: string | null;
  bond: string | null;
};

export type Posting = {
  title: string;
  location: string;
  description: string;
};

const INDIA =
  /\b(india|bengaluru|bangalore|hyderabad|mumbai|navi mumbai|pune|gurgaon|gurugram|noida|new delhi|delhi|ncr|chennai|kolkata|ahmedabad|jaipur|kochi|chandigarh|mohali|indore|coimbatore|trivandrum|thiruvananthapuram|karnataka|telangana|maharashtra|haryana|tamil nadu|himachal)\b/i;
const REMOTE = /\b(remote|anywhere|work from home|wfh|distributed)\b/i;
const GLOBAL =
  /\b(anywhere|worldwide|global(?:ly)?|any location|apac|asia|asia[- ]pacific)\b/i;

export type Place = "india" | "remote_open" | "remote_unstated" | "elsewhere";

export function readPlace(location: string): Place {
  if (INDIA.test(location)) return "india";
  if (REMOTE.test(location)) {
    if (GLOBAL.test(location.replace(/remote/gi, ""))) return "remote_open";
    const rest = location
      .replace(
        /remote|work from home|wfh|distributed|hybrid|friendly|first/gi,
        "",
      )
      .replace(/[^a-z]/gi, "");
    return rest ? "elsewhere" : "remote_unstated";
  }
  if (GLOBAL.test(location)) return "remote_open";
  return location.trim() ? "elsewhere" : "remote_unstated";
}

type Found = { text: string; excerpt: string; match: RegExpMatchArray };
function find(text: string, pattern: RegExp): Found | null {
  const match = text.match(pattern);
  if (!match || match.index === undefined) return null;
  return {
    text: match[0],
    excerpt: excerptAt(text, match.index, match[0].length),
    match,
  };
}

const check = (
  key: CheckKey,
  label: string,
  state: CheckState,
  detail: string,
  extra: Partial<EligibilityCheck> = {},
): EligibilityCheck => ({
  key,
  label,
  state,
  detail,
  excerpt: null,
  resolveBy: "nobody",
  needsAnswer: null,
  ...extra,
});

/** Years named next to graduation words. An internship year is not a batch. */
export function readBatches(text: string): {
  years: number[];
  excerpt: string | null;
  open: "after" | "before" | null;
} {
  const patterns = [
    /(?:graduat\w*|class of|batch(?: of)?|pass(?:ing)?[- ]?out(?: in| of)?|complet\w+ (?:your |their |a )?(?:degree|studies))[^.\n]{0,90}?\b20[2-3]\d\b(?:[^.\n]{0,40}\b20[2-3]\d\b)*/i,
    /\b20[2-3]\d\b(?:\s*(?:,|\/|&|and|or|-|–|to)\s*\b20[2-3]\d\b)*\s*(?:graduat\w*|batch|pass[- ]?outs?|grads?)\b/i,
  ];
  for (const pattern of patterns) {
    const hit = find(text, pattern);
    if (!hit) continue;
    // "Summer 2027 internship" and "start in July 2027" must not lend their
    // year. "Graduating in Spring 2028" must keep it.
    const cleaned = hit.text.replace(
      /\b(?:intern(?:ship)?s?|start\w*|join\w*|begin\w*|available|commenc\w*)\b[^.\n]{0,30}?\b20[2-3]\d\b|\b20[2-3]\d\s+(?:(?:summer|winter)\s+)?(?:intern(?:ship)?s?|start|cohort|program(?:me)?)\b/gi,
      " ",
    );
    let years = [...cleaned.matchAll(/\b(20[2-3]\d)\b/g)].map((m) =>
      Number(m[1]),
    );
    if (years.length === 0) continue;
    if (
      years.length === 2 &&
      /between|from|to\b|through|–|\d\s*-\s*[a-z]*\s*\d/i.test(cleaned)
    ) {
      const [low, high] = [Math.min(...years), Math.max(...years)];
      years = Array.from({ length: high - low + 1 }, (_, i) => low + i);
    }
    const near = hit.excerpt.slice(hit.excerpt.indexOf(hit.text.slice(0, 12)));
    const open =
      /\b20[2-3]\d\s*(?:or later|or after|onwards?|and (?:after|later|above|beyond))|\b(?:after|no earlier than)\s+(?:[a-z/]+\s+){0,2}20[2-3]\d/i.test(
        near,
      )
        ? "after"
        : /\b20[2-3]\d\s*(?:or (?:earlier|before))|\b(?:by|before|no later than|until)\s+(?:[a-z/]+\s+){0,3}20[2-3]\d/i.test(
              near,
            )
          ? "before"
          : null;
    return { years: [...new Set(years)].sort(), excerpt: hit.excerpt, open };
  }
  return { years: [], excerpt: null, open: null };
}

function gradBatch(text: string, facts: Facts): EligibilityCheck {
  const label = "Graduation batch";
  const batch = readBatches(text);
  if (batch.years.length === 0)
    return check("gradBatch", label, "missing", "The posting names no batch.", {
      resolveBy: "employer",
    });
  const said =
    batch.years.length > 2
      ? `${batch.years[0]} to ${batch.years.at(-1)}`
      : batch.years.join(" or ");
  const wanted = `Asks for ${said}${batch.open === "after" ? " or later" : batch.open === "before" ? " or earlier" : ""} graduates.`;
  if (!facts.gradMonth)
    return check("gradBatch", label, "missing", wanted, {
      excerpt: batch.excerpt,
      resolveBy: "you",
      needsAnswer: "grad_month",
    });
  const mine = Number(facts.gradMonth.slice(0, 4));
  const ok =
    batch.years.includes(mine) ||
    (batch.open === "after" && mine >= batch.years[0]) ||
    (batch.open === "before" && mine <= (batch.years.at(-1) as number));
  return check(
    "gradBatch",
    label,
    ok ? "satisfied" : "excluded",
    `${wanted} You graduate in ${mine}.`,
    { excerpt: batch.excerpt },
  );
}

const STUDY =
  /\b(?:degree|bachelor|master['’]?s|b\.? ?tech|m\.? ?tech|b\.e|b\.s|m\.s|bca|mca|diploma|ph\.?d|graduat\w*|undergrad\w*|qualification|education|disciplines?|branch(?:es)?|stream|field|pursuing|students?|studying|major(?:s|ing)? in)\b/i;
const STUDY_SHORT = /\b(?:BE|BS|BSc|MS|MSc|ME)\b/;

/** "Strong software engineering practices" is a skill. Only a sentence about study names a branch. */
function findStudy(text: string, pattern: RegExp): Found | null {
  let from = 0;
  for (const part of text.split(/((?<=[a-z)]{3}[.!?])\s+|\n+)/)) {
    const match = part.match(pattern);
    if (
      match?.index !== undefined &&
      (STUDY.test(part) || STUDY_SHORT.test(part))
    )
      return {
        text: match[0],
        excerpt: excerptAt(text, from + match.index, match[0].length),
        match,
      };
    from += part.length;
  }
  return null;
}

/** "Computer Science, Engineering or related" also takes civil or mechanical. */
const ANY_ENGINEERING =
  /(?:[,(/]\s*(?:or |and )?|\b(?:in|or|any)\s+)engineering\b(?!\s*(?:experience|roles?|teams?|work|manag|leader|principles|practices))/i;
const DEGREE_LINE =
  /\b(?:degree|bachelor|master['’]?s|b\.? ?tech|b\.?s\.?|ph\.?d|graduat(?:e|ing) (?:in|with)|pursuing|major(?:ing)? in)\b/i;

function degree(text: string, facts: Facts): EligibilityCheck {
  const label = "Degree and branch";
  const any = find(
    text,
    /\b(any (?:branch|discipline|stream|degree|engineering)|all branches|equivalent (?:practical |work )?experience|no degree|regardless of (?:degree|branch))\b[^.\n]{0,60}/i,
  );
  const cs = findStudy(
    text,
    /\b(?:computer science|computer engineering|software engineering|information technology|CSE?\/?IT|\bCSE\b)\b[^.\n]{0,140}/i,
  );
  const related = find(
    text,
    /\b(?:or|and)\s+(?:an?\s+)?(?:\w+\s+)?(?:related|similar|relevant|equivalent|quantitative|technical)\s*(?:technical |engineering |quantitative |stem )?(?:field|discipline|degree|branch|major|subject|stream)s?\b/i,
  );
  const engineering = text
    .split(/\n+|(?<=[a-z)]{3}[.!?])\s+/)
    .find((line) => DEGREE_LINE.test(line) && ANY_ENGINEERING.test(line));
  if (!any && engineering)
    return check(
      "degree",
      label,
      "satisfied",
      "Accepts engineering as a field of study.",
      { excerpt: engineering.trim().slice(0, 240) },
    );
  if (any)
    return check(
      "degree",
      label,
      "satisfied",
      "Open beyond a computer science degree.",
      {
        excerpt: any.excerpt,
      },
    );
  if (!cs)
    return check("degree", label, "missing", "The posting names no branch.", {
      resolveBy: "employer",
    });
  if (!facts.branch)
    return check(
      "degree",
      label,
      "missing",
      "Names computer science. Your branch is not confirmed.",
      {
        excerpt: cs.excerpt,
        resolveBy: "you",
        needsAnswer: "branch",
      },
    );
  if (/computer|software|information technology/i.test(facts.branch))
    return check("degree", label, "satisfied", `You study ${facts.branch}.`, {
      excerpt: cs.excerpt,
    });
  if (related)
    return check(
      "degree",
      label,
      "conflict",
      `Says "related field". Nothing here says whether ${facts.branch} counts.`,
      { excerpt: related.excerpt, resolveBy: "employer" },
    );
  const strict = /\b(must|only|required|mandatory|strictly)\b/i.test(
    cs.excerpt,
  );
  return check(
    "degree",
    label,
    strict ? "excluded" : "conflict",
    strict
      ? `Requires a computer science branch. You study ${facts.branch}.`
      : `Names computer science without saying other branches are refused.`,
    { excerpt: cs.excerpt, resolveBy: strict ? "nobody" : "employer" },
  );
}

function cgpa(text: string, facts: Facts): EligibilityCheck | null {
  const points =
    find(
      text,
      /\b(?:c?gpa)\b[^.\d\n]{0,40}(\d(?:\.\d+)?)\s*(?:\/\s*(\d+(?:\.\d+)?))?/i,
    ) ??
    find(
      text,
      /\b(\d(?:\.\d+)?)\s*(?:\/\s*(\d+(?:\.\d+)?))?\s*\+?\s*(?:and above\s*)?c?gpa\b/i,
    );
  const percent = find(
    text,
    /\b([5-9]\d)\s*%\s*(?:and above|or above|throughout|aggregate|marks|in (?:x|10th|12th|graduation))/i,
  );
  if (!points && !percent) return null;
  const label = "Marks";
  if (percent && !points)
    return check(
      "cgpa",
      label,
      "missing",
      `Asks for ${percent.match[1]}%. A CGPA is not converted to a percentage without your college's rule.`,
      { excerpt: percent.excerpt, resolveBy: "you", needsAnswer: "percentage" },
    );
  const hit = points as Found;
  const need = Number(hit.match[1]);
  const scale = hit.match[2] ? Number(hit.match[2]) : need > 4 ? 10 : null;
  if (scale === null)
    return check(
      "cgpa",
      label,
      "conflict",
      `Asks for ${need} but not on which scale.`,
      {
        excerpt: hit.excerpt,
        resolveBy: "employer",
      },
    );
  if (facts.cgpa === null || facts.cgpaScale === null)
    return check(
      "cgpa",
      label,
      "missing",
      `Asks for ${need} out of ${scale}.`,
      {
        excerpt: hit.excerpt,
        resolveBy: "you",
        needsAnswer: "cgpa",
      },
    );
  if (facts.cgpaScale !== scale)
    return check(
      "cgpa",
      label,
      "conflict",
      `Asks on a ${scale}-point scale. Yours is out of ${facts.cgpaScale}.`,
      {
        excerpt: hit.excerpt,
        resolveBy: "employer",
      },
    );
  return check(
    "cgpa",
    label,
    facts.cgpa >= need ? "satisfied" : "excluded",
    `Asks for ${need} out of ${scale}. You have ${facts.cgpa}.`,
    { excerpt: hit.excerpt },
  );
}

function backlogs(text: string, facts: Facts): EligibilityCheck | null {
  const hit = find(
    text,
    /\b(?:no|without|zero)\s+(?:active |current |standing |pending )?(?:backlogs?|arrears?)\b/i,
  );
  if (!hit) return null;
  if (facts.backlogs === null)
    return check(
      "backlogs",
      "Backlogs",
      "missing",
      "Asks for no active backlogs.",
      {
        excerpt: hit.excerpt,
        resolveBy: "you",
        needsAnswer: "backlogs",
      },
    );
  return check(
    "backlogs",
    "Backlogs",
    facts.backlogs === 0 ? "satisfied" : "excluded",
    `Asks for none. You reported ${facts.backlogs}.`,
    { excerpt: hit.excerpt },
  );
}

/** Lowest number of years asked of the applicant. */
export function readYears(
  text: string,
): { years: number; excerpt: string } | null {
  const pattern =
    /\b(?:minimum(?: of)?|at least|over|around)?\s*(\d{1,2})(?:\.\d)?\s*(?:\+|plus)?\s*(?:(?:-|–|to)\s*(\d{1,2})\s*\+?\s*)?(?:years?|yrs?)\b(?!\s*(?:old|ago|contract|bond|degree|program))([^.\n]{0,80})/gi;
  let best: { years: number; excerpt: string } | null = null;
  for (const match of text.matchAll(pattern)) {
    // Only the same sentence counts. The one before is about something else.
    const lead =
      text
        .slice(Math.max(0, match.index - 70), match.index)
        .split(/[.;\n]/)
        .at(-1) ?? "";
    const around = lead + match[0];
    if (
      !/experience|exp\b|working|hands[- ]on|expertise|proficien\w+|must[- ]have|building|professional|industry|software|engineering|development/i.test(
        around,
      )
    )
      continue;
    if (
      /\b(we have|we've|founded|for over|past|last|within|alumni|scientists|team (?:has|with|brings)|combined|less than|no more than|up to)\b/i.test(
        around.slice(0, 90),
      )
    )
      continue;
    const years = Number(match[1]);
    if (years > 20) continue;
    // Several lines usually list separate skills. The strictest one governs.
    if (!best || years > best.years)
      best = { years, excerpt: excerptAt(text, match.index, match[0].length) };
  }
  return best;
}

const EARLY =
  /\b(intern(?:ship)?|graduate|new grad|fresher|freshers|entry[- ]level|early career|campus|trainee|apprentice|junior|jr\.?|sde[- ]?(?:1|i)\b|engineer[- ]?(?:1|i)\b|associate (?:software|developer|engineer))\b/i;
const SENIOR =
  /\b(senior|sr\.?|staff|principal|lead|manager|director|head|vp|architect|distinguished|fellow|chief|(?:sde|sdet|engineer|developer|swe|scientist)[- ]{0,3}[2-4]|(?<!\bI\/)(?:ii|iii|iv)|sme)\b/i;

export function readLevel(title: string): "early" | "senior" | "open" {
  // "Senior Associate" is senior; "Associate Software Engineer" is not.
  if (/\bintern(?:ship)?\b/i.test(title)) return "early";
  if (SENIOR.test(title)) return "senior";
  return EARLY.test(title) ? "early" : "open";
}

function experience(post: Posting, rules: AgentRules): EligibilityCheck[] {
  const out: EligibilityCheck[] = [];
  const level = readLevel(post.title);
  if (level === "senior")
    out.push(
      check(
        "seniority",
        "Level",
        rules.allowSenior ? "preference" : "excluded",
        "The title is a senior or lead role.",
        { excerpt: post.title },
      ),
    );
  const years = readYears(post.description);
  if (years) {
    const over = years.years > rules.maxYears;
    out.push(
      check(
        "experience",
        "Experience",
        over ? (level === "early" ? "conflict" : "excluded") : "satisfied",
        over && level === "early"
          ? `Title is early-career, yet it asks for ${years.years}+ years.`
          : `Asks for ${years.years}+ years. Your rule allows up to ${rules.maxYears}.`,
        {
          excerpt: years.excerpt,
          resolveBy: over && level === "early" ? "employer" : "nobody",
        },
      ),
    );
  } else {
    const open = find(
      post.description,
      /\b(?:freshers?|new grads?|recent graduates?|no (?:prior|previous) (?:work )?experience)\b[^.\n]{0,80}/i,
    );
    if (open && level === "open") {
      out.push(
        check("experience", "Experience", "satisfied", "Open to freshers.", {
          excerpt: open.excerpt,
        }),
      );
      return out;
    }
    out.push(
      check(
        "experience",
        "Experience",
        level === "early" ? "satisfied" : "missing",
        level === "early"
          ? "Early-career role with no years stated."
          : "No years of experience stated.",
        { resolveBy: level === "early" ? "nobody" : "employer" },
      ),
    );
  }
  return out;
}

function location(
  post: Posting,
  facts: Facts,
  rules: AgentRules,
): EligibilityCheck {
  const label = "Location";
  const place = readPlace(post.location);
  const limited = find(
    post.description,
    /\b(?:must (?:be|reside|live|work)|only (?:open to|considering|accept\w*|hir\w+)|residents? of|located in|based in|authori[sz]ed to work in|eligible to work in)\b[^.\n]{0,60}\b(united states|u\.?s\.?a?\b|canada|united kingdom|uk|europe|eu\b|germany|australia|singapore|latam|brazil)/i,
  );
  if (place === "elsewhere")
    return check(
      "location",
      label,
      "excluded",
      `Listed for ${post.location}, not India.`,
      {
        excerpt: post.location,
      },
    );
  if (limited && !INDIA.test(limited.excerpt))
    return place === "india"
      ? check(
          "location",
          label,
          "conflict",
          `Listed for ${post.location}, but the text limits it elsewhere.`,
          {
            excerpt: limited.excerpt,
            resolveBy: "employer",
          },
        )
      : check(
          "location",
          label,
          "excluded",
          "Remote, but limited to another country.",
          {
            excerpt: limited.excerpt,
          },
        );
  if (place === "remote_unstated") {
    const india = find(post.description, INDIA);
    if (india && /hir|based|locat|remote|office|team/i.test(india.excerpt))
      return check("location", label, "satisfied", "The text mentions India.", {
        excerpt: india.excerpt,
      });
    return check(
      "location",
      label,
      rules.includeRemoteUnstated ? "missing" : "excluded",
      "Remote, but no hiring country is stated.",
      { excerpt: post.location || null, resolveBy: "employer" },
    );
  }
  if (place === "remote_open")
    return check(
      "location",
      label,
      "satisfied",
      "Remote across a region that includes India.",
      {
        excerpt: post.location,
      },
    );
  if (REMOTE.test(post.location))
    return check("location", label, "satisfied", "Remote in India.", {
      excerpt: post.location,
    });
  if (facts.cities.length === 0 && facts.relocate === null)
    return check(
      "location",
      label,
      "missing",
      `On site or hybrid in ${post.location}. Your cities are not confirmed.`,
      {
        excerpt: post.location,
        resolveBy: "you",
        needsAnswer: "cities",
      },
    );
  const near = facts.cities.some((city) => sameCity(post.location, city));
  if (
    near ||
    /any|anywhere/i.test(facts.cities.join(" ")) ||
    facts.relocate === "yes"
  )
    return check(
      "location",
      label,
      "satisfied",
      `${post.location} works for you.`,
      { excerpt: post.location },
    );
  return check(
    "location",
    label,
    "preference",
    `${post.location} is outside your preferred cities.`,
    {
      excerpt: post.location,
    },
  );
}

const CITY_ALIASES: string[][] = [
  ["bengaluru", "bangalore"],
  ["gurugram", "gurgaon"],
  ["mumbai", "navi mumbai"],
  ["delhi", "new delhi", "ncr", "noida", "gurugram", "gurgaon"],
];
export function sameCity(location: string, city: string): boolean {
  const place = location.toLowerCase();
  const name = city.trim().toLowerCase();
  if (!name) return false;
  if (place.includes(name)) return true;
  return CITY_ALIASES.some((group) =>
    group[0] === name || (group.length === 2 && group.includes(name))
      ? group.some((alias) => place.includes(alias))
      : false,
  );
}

const rupees = (value: number) => `₹${value.toLocaleString("en-IN")}`;

/** Monthly stipend and yearly CTC are read separately and never converted. */
export function readPay(text: string): {
  stipend: { low: number; high: number; excerpt: string } | null;
  ctc: { low: number; high: number; excerpt: string; fixed: boolean } | null;
} {
  const amount = (raw: string, unit: string | undefined) => {
    const value = Number(raw.replace(/,/g, ""));
    if (/^(l|lpa|lakhs?|lacs?)$/i.test(unit ?? "")) return value * 100_000;
    if (/^k$/i.test(unit ?? "")) return value * 1_000;
    return value;
  };
  const money = String.raw`(?:₹|rs\.?|inr)\s*([\d,]+(?:\.\d+)?)\s*(k|l|lpa|lakhs?|lacs?)?(?:\s*(?:-|–|to)\s*(?:₹|rs\.?|inr)?\s*([\d,]+(?:\.\d+)?)\s*(k|l|lpa|lakhs?|lacs?)?)?`;
  const monthly =
    find(
      text,
      new RegExp(
        `${money}\\s*(?:\\/|per|a|p\\.?)\\s*(?:month|mo\\b|m\\b|pm\\b)`,
        "i",
      ),
    ) ??
    find(
      text,
      new RegExp(
        `stipend[^.\\n₹]{0,40}${money}(?!\\s*(?:lpa|per annum|\\/\\s*year))`,
        "i",
      ),
    );
  const yearly =
    find(
      text,
      new RegExp(
        `${money}\\s*(?:lpa|per annum|p\\.?a\\.?\\b|(?:\\/|per|a)\\s*(?:year|yr|annum))`,
        "i",
      ),
    ) ??
    find(
      text,
      /()()\b(\d+(?:\.\d+)?)\s*(?:(?:-|–|to)\s*(\d+(?:\.\d+)?))?\s*(?:lpa|lakhs? per annum)\b/i,
    ) ??
    find(
      text,
      new RegExp(
        `\\b(?:ctc|compensation|salary)\\b[^.\\n₹]{0,40}${money}`,
        "i",
      ),
    );
  const range = (hit: Found | null) => {
    if (!hit) return null;
    const [, a, au, b, bu] = hit.match;
    if (!a && b) {
      const low = Number(b) * 100_000;
      return {
        low,
        high: bu ? Number(bu) * 100_000 : low,
        excerpt: hit.excerpt,
      };
    }
    const unit = au ?? bu;
    const lpa = /lpa|lakh/i.test(hit.text) && !unit ? "lpa" : unit;
    const low = amount(a, lpa);
    return { low, high: b ? amount(b, bu ?? lpa) : low, excerpt: hit.excerpt };
  };
  const stipend = range(monthly);
  const ctc = range(yearly);
  return {
    stipend,
    ctc: ctc ? { ...ctc, fixed: /\bfixed|base\b/i.test(ctc.excerpt) } : null,
  };
}

function pay(text: string, facts: Facts): EligibilityCheck[] {
  const found = readPay(text);
  const out: EligibilityCheck[] = [];
  const one = (
    key: "stipend" | "ctc",
    label: string,
    range: { low: number; high: number; excerpt: string } | null,
    mine: number | null,
    per: string,
  ) => {
    if (!range) return;
    const shown =
      range.low === range.high
        ? rupees(range.low)
        : `${rupees(range.low)} to ${rupees(range.high)}`;
    if (mine === null)
      out.push(
        check(key, label, "preference", `${shown} ${per}.`, {
          excerpt: range.excerpt,
        }),
      );
    else
      out.push(
        check(
          key,
          label,
          range.high >= mine ? "satisfied" : "preference",
          `${shown} ${per}. Your minimum is ${rupees(mine)}.`,
          { excerpt: range.excerpt },
        ),
      );
  };
  one("stipend", "Stipend", found.stipend, facts.stipendMin, "a month");
  one(
    "ctc",
    found.ctc?.fixed ? "Yearly pay (fixed)" : "Yearly CTC",
    found.ctc,
    facts.ctcMin,
    "a year",
  );
  return out;
}

function conditions(post: Posting, facts: Facts): EligibilityCheck[] {
  const text = post.description;
  const out: EligibilityCheck[] = [];
  const auth = find(
    text,
    /\b(?:security clearance|(?:us|u\.s\.) citizen\w*|citizenship (?:is )?required|(?:not|unable to|cannot|don't) (?:offer |provide )?sponsor\w*|no (?:visa )?sponsorship)\b[^.\n]{0,80}/i,
  );
  if (auth && readPlace(post.location) !== "india")
    out.push(
      check(
        "workAuth",
        "Right to work",
        /clearance|citizen/i.test(auth.text) ? "excluded" : "missing",
        "The posting limits who can legally work in this role.",
        { excerpt: auth.excerpt, resolveBy: "employer" },
      ),
    );
  const intern = /\bintern(?:ship)?\b/i.test(post.title);
  const dates =
    find(
      text,
      /\b(?:start(?:s|ing)?|commenc\w+|from|joining)\b[^.\n]{0,30}\b(?:jan|feb|mar|apr|may|june?|july?|aug|sep|oct|nov|dec)[a-z]*\.?\s*(?:20\d\d)?[^.\n]{0,50}/i,
    ) ??
    find(
      text,
      /\b(\d{1,2})\s*(?:-|–|to)?\s*(\d{1,2})?\s*[- ]?(?:months?|weeks?)\b[^.\n]{0,40}\bintern\w*|intern\w*[^.\n]{0,60}\b(\d{1,2})\s*(?:-|–|to)?\s*(\d{1,2})?\s*[- ]?(?:months?|weeks?)\b/i,
    );
  if (intern) {
    if (!dates)
      out.push(
        check(
          "dates",
          "Internship dates",
          "missing",
          "No dates or length stated.",
          { resolveBy: "employer" },
        ),
      );
    else
      out.push(
        facts.availableFrom
          ? check(
              "dates",
              "Internship dates",
              "preference",
              `You are free from ${facts.availableFrom}. Compare with the posting.`,
              { excerpt: dates.excerpt },
            )
          : check(
              "dates",
              "Internship dates",
              "missing",
              "Dates are stated. Yours are not confirmed.",
              {
                excerpt: dates.excerpt,
                resolveBy: "you",
                needsAnswer: "available_from",
              },
            ),
      );
  }
  const noc = find(
    text,
    /\b(?:NOC|no[- ]objection certificate|college permission|permission from (?:the |your )?(?:college|university|institute))\b/i,
  );
  if (noc)
    out.push(
      facts.noc === null
        ? check(
            "noc",
            "College permission",
            "missing",
            "Asks for a no-objection certificate.",
            { excerpt: noc.excerpt, resolveBy: "you", needsAnswer: "noc" },
          )
        : check(
            "noc",
            "College permission",
            facts.noc === "yes" ? "satisfied" : "conflict",
            facts.noc === "yes"
              ? "You can get this certificate."
              : "You said you cannot get this certificate yet.",
            {
              excerpt: noc.excerpt,
              resolveBy: facts.noc === "yes" ? "nobody" : "you",
            },
          ),
    );
  const bond = find(
    text,
    /\b(?:service (?:bond|agreement)|employment bond|\d+[- ](?:year|month)s? bond|bond (?:of|period)|training bond)\b[^.\n]{0,80}/i,
  );
  if (bond)
    out.push(
      facts.bond === "no"
        ? check(
            "bond",
            "Bond",
            "excluded",
            "Requires a bond. You said you will not accept one.",
            { excerpt: bond.excerpt },
          )
        : check(
            "bond",
            "Bond",
            facts.bond === "yes" ? "preference" : "missing",
            "Requires a bond. Read its length and penalty.",
            {
              excerpt: bond.excerpt,
              resolveBy: facts.bond ? "nobody" : "you",
              needsAnswer: facts.bond ? null : "bond",
            },
          ),
    );
  const ppo = find(
    text,
    /\b(?:PPO|pre[- ]placement offer|full[- ]time (?:offer|conversion|opportunity)|convert\w* to full[- ]time)\b[^.\n]{0,80}/i,
  );
  if (ppo)
    out.push(
      check(
        "ppo",
        "Full-time offer",
        "preference",
        "Mentions a possible full-time offer. This is not a promise.",
        { excerpt: ppo.excerpt },
      ),
    );
  return out;
}

const FEE =
  /\b(?:(?:training|course|registration|enrol?lment|program(?:me)?|internship|joining|server|certificat(?:e|ion))[ -](?:fees?|charges)|fees? (?:is|are) (?:payable|applicable))\b/gi;
const NO_FEE =
  /\b(?:no|not|never|neither|nor|none|without|zero|free|waived?|reimburs\w*|sponsor\w*|covers?|covered|we pay|paid by)\b|n['’]t\b/i;

/** Real employers do not charge interns. The posting's own words are shown. */
function fee(text: string): EligibilityCheck | null {
  for (const match of text.matchAll(FEE)) {
    const before = text.slice(0, match.index).split(/[.\n]/).at(-1) ?? "";
    const after = text.slice(match.index).split(/[.\n]/)[0];
    if (NO_FEE.test(before + after)) continue;
    return check("fee", "Money", "excluded", "You would have to pay them.", {
      excerpt: excerptAt(text, match.index, match[0].length),
    });
  }
  return null;
}

export function checkEligibility(
  post: Posting,
  facts: Facts,
  rules: AgentRules,
): EligibilityCheck[] {
  const text = post.description;
  return [
    location(post, facts, rules),
    ...experience(post, rules),
    gradBatch(`${post.title}\n${text}`, facts),
    degree(text, facts),
    cgpa(text, facts),
    backlogs(text, facts),
    ...pay(text, facts),
    ...conditions(post, facts),
    fee(text),
  ].filter((item): item is EligibilityCheck => item !== null);
}

export function verdictOf(checks: EligibilityCheck[]): Verdict {
  if (checks.some((item) => item.state === "excluded")) return "excluded";
  return checks.some(
    (item) => item.state === "missing" || item.state === "conflict",
  )
    ? "check"
    : "eligible";
}
