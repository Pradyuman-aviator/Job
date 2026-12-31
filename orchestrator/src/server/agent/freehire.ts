/**
 * Freehire is an open index of millions of postings, free for personal use.
 * Only beginner searches are read, and only jobs that could suit are kept.
 */
import type { Feed, RawOpening } from "./feeds";
import { suitsBeginner, titleKey } from "./fit";
import { getJson, NotFound } from "./net";
import { cleanEmployer } from "./text";

const API = "https://freehire.me/api/v1";
const PAGE = 100;
/** Freehire serves at most 10,000 rows of one search. */
const MOST_PAGES = 100;

type Search = Record<string, string>;
const RECENT = { is_tech: "tech", posted_within_days: "30" };
const WORLDWIDE = { ...RECENT, regions: "global", work_mode: "remote" };
export const FREEHIRE_SEARCHES: Record<
  string,
  { label: string; searches: Search[] }
> = {
  "india-internships": {
    label: "Freehire, internships in India",
    searches: [
      { ...RECENT, countries: "in", seniority: "intern" },
      { ...RECENT, countries: "in", employment_type: "internship" },
    ],
  },
  "india-junior": {
    label: "Freehire, junior jobs in India",
    searches: [{ ...RECENT, countries: "in", seniority: "junior" }],
  },
  "remote-worldwide": {
    label: "Freehire, remote worldwide",
    searches: [
      { ...WORLDWIDE, seniority: "intern" },
      { ...WORLDWIDE, seniority: "junior" },
    ],
  },
};

export type FreehireJob = {
  public_slug: string;
  source: string;
  source_type?: string;
  apply_url?: string;
  title: string;
  company?: string;
  location?: string;
  countries?: string[] | null;
  cities?: string[] | null;
  regions?: string[] | null;
  work_mode?: string | null;
  description?: string;
  posted_at?: string | null;
  updated_at?: string | null;
  closed_at?: string | null;
};
type Page = { data: FreehireJob[]; meta: { total: number } };

/** The employer's words first, then what Freehire worked out about the place. */
export function placeOf(job: FreehireJob): string {
  const parts = [job.location?.trim() || (job.cities ?? []).join(", ")];
  const says = (pattern: RegExp) => pattern.test(parts.join(" "));
  // With several countries listed, the employer's own words must name India.
  if (job.countries?.join() === "in" && !says(/\bindia\b/i))
    parts.push("India");
  if (job.work_mode === "remote" && !says(/remote/i)) parts.push("Remote");
  if (
    !job.countries?.length &&
    job.regions?.includes("global") &&
    !says(/worldwide|anywhere|global/i)
  )
    parts.push("Worldwide");
  return parts.filter(Boolean).join(", ");
}

const iso = (value: string | null | undefined) => {
  const time = Date.parse(value ?? "");
  return Number.isNaN(time) ? null : new Date(time).toISOString();
};

/** Drops closed, unsuitable and copied postings. */
export function keepSuitable(jobs: FreehireJob[]): RawOpening[] {
  const best = new Map<string, FreehireJob>();
  // An employer's own board wins over a copy. The slug keeps the pick steady.
  const rank = (job: FreehireJob) =>
    `${job.source_type === "ats" ? 0 : 1}${job.public_slug}`;
  for (const job of jobs) {
    // Without a named employer or a page behind it, a job cannot be checked.
    if (!/\p{L}{2}/u.test(job.company ?? "") || job.source === "telegram")
      continue;
    if (job.closed_at) continue;
    if (!suitsBeginner(job.title, job.description ?? "")) continue;
    const place = job.cities?.length
      ? [...job.cities].sort().join()
      : (job.location ?? "").toLowerCase();
    const key = `${titleKey(cleanEmployer(job.company as string), job.title)}|${place}`;
    const old = best.get(key);
    if (!old || rank(job) < rank(old)) best.set(key, job);
  }
  return [...best.values()].map((job) => {
    const page = `https://freehire.me/jobs/${encodeURIComponent(job.public_slug)}`;
    return {
      jobId: job.public_slug,
      key: `freehire:${job.public_slug}`,
      employer: (job.company as string).trim(),
      title: job.title.trim(),
      location: placeOf(job),
      url: page,
      applyUrl: job.apply_url?.startsWith("https://") ? job.apply_url : page,
      description: (job.description ?? "").trim(),
      postedAt: iso(job.posted_at),
      deadlineAt: null,
      updatedToken: job.updated_at ?? null,
    };
  });
}

async function readPage(search: Search, offset: number): Promise<Page> {
  const query = new URLSearchParams({
    ...search,
    description_format: "text",
    sort: "posted_at",
    order: "desc",
    limit: String(PAGE),
    offset: String(offset),
  });
  const url = `${API}/agent/jobs/search?${query}`;
  // One slow page should not throw away the other twenty.
  return getJson<Page>(url).catch(() => getJson<Page>(url));
}

export const freehire: Feed = {
  async list(token) {
    const plan = FREEHIRE_SEARCHES[token];
    if (!plan) throw new Error("Unknown Freehire search");
    const found = new Map<string, FreehireJob>();
    for (const search of plan.searches)
      for (let page = 0; page < MOST_PAGES; page += 1) {
        const { data, meta } = await readPage(search, page * PAGE);
        for (const job of data) found.set(job.public_slug, job);
        // A page can come back a few jobs short, so only the total ends it.
        if ((page + 1) * PAGE >= meta.total) break;
        if (data.length === 0)
          throw new Error("Freehire stopped before the end of its list");
      }
    return keepSuitable([...found.values()]);
  },
  /** Jobs older than the search window leave the list while still open. */
  async stillOpen(jobId) {
    try {
      const { data } = await getJson<{ data: FreehireJob }>(
        `${API}/jobs/${encodeURIComponent(jobId)}`,
      );
      return !data.closed_at;
    } catch (error) {
      if (error instanceof NotFound) return false;
      throw error;
    }
  },
};
