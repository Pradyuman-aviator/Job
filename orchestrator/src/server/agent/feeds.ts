/** Readers for employers' own public job boards. */
import type { FormQuestion, SourceKind } from "@shared/agent-types";
import { getJson } from "./net";
import { htmlToText } from "./text";

export type RawOpening = {
  jobId: string;
  /** Overrides the default identity, for feeds that carry many employers. */
  key?: string;
  employer: string | null;
  title: string;
  location: string;
  url: string;
  applyUrl: string;
  /** null means the list left it out and it must be read separately. */
  description: string | null;
  postedAt: string | null;
  deadlineAt: string | null;
  updatedToken: string | null;
};
export type Detail = {
  description: string;
  questions: FormQuestion[] | null;
  deadlineAt?: string | null;
};
export type Feed = {
  list(token: string): Promise<RawOpening[]>;
  detail?(token: string, jobId: string): Promise<Detail>;
};

const iso = (value: unknown): string | null => {
  if (value === null || value === undefined || value === "") return null;
  const date = new Date(value as string | number);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
};
const slug = (token: string) => encodeURIComponent(token);

type GreenhouseJob = {
  id: number;
  title: string;
  company_name?: string;
  location?: { name?: string };
  offices?: Array<{ name?: string; location?: string | null }>;
  absolute_url: string;
  updated_at?: string;
  first_published?: string;
  application_deadline?: string | null;
  content?: string;
  questions?: Array<{
    label: string;
    required: boolean | null;
    fields: Array<{ type: string }>;
  }>;
};

const greenhouse: Feed = {
  async list(token) {
    const body = await getJson<{ jobs: GreenhouseJob[] }>(
      `https://boards-api.greenhouse.io/v1/boards/${slug(token)}/jobs`,
    );
    return body.jobs.map((job) => ({
      jobId: String(job.id),
      employer: job.company_name?.trim() || null,
      title: job.title.trim(),
      location: job.location?.name?.trim() ?? "",
      url: job.absolute_url,
      applyUrl: `https://job-boards.greenhouse.io/${slug(token)}/jobs/${job.id}`,
      description: null,
      postedAt: iso(job.first_published),
      deadlineAt: iso(job.application_deadline),
      updatedToken: job.updated_at ?? null,
    }));
  },
  async detail(token, jobId) {
    const job = await getJson<GreenhouseJob>(
      `https://boards-api.greenhouse.io/v1/boards/${slug(token)}/jobs/${slug(jobId)}?questions=true`,
    );
    return {
      description: htmlToText(job.content ?? ""),
      deadlineAt: iso(job.application_deadline),
      questions:
        job.questions?.map((question) => ({
          label: question.label.trim(),
          required: Boolean(question.required),
          type: question.fields[0]?.type ?? "text",
        })) ?? null,
    };
  },
};

type LeverJob = {
  id: string;
  text: string;
  categories?: {
    location?: string;
    allLocations?: string[];
    commitment?: string;
  };
  createdAt?: number;
  descriptionPlain?: string;
  lists?: Array<{ text: string; content: string }>;
  additionalPlain?: string;
  hostedUrl: string;
  applyUrl: string;
  workplaceType?: string;
};
const lever: Feed = {
  async list(token) {
    const jobs = await getJson<LeverJob[]>(
      `https://api.lever.co/v0/postings/${slug(token)}?mode=json`,
    );
    return jobs.map((job) => {
      const places = job.categories?.allLocations?.length
        ? job.categories.allLocations
        : [job.categories?.location ?? ""];
      if (job.workplaceType === "remote" && !/remote/i.test(places.join()))
        places.push("Remote");
      return {
        jobId: job.id,
        employer: null,
        title: job.text.trim(),
        location: places.filter(Boolean).join("; "),
        url: job.hostedUrl,
        applyUrl: job.applyUrl,
        description: [
          job.descriptionPlain,
          ...(job.lists ?? []).map(
            (list) => `${list.text}\n${htmlToText(list.content)}`,
          ),
          job.additionalPlain,
        ]
          .filter(Boolean)
          .join("\n\n")
          .trim(),
        postedAt: iso(job.createdAt),
        deadlineAt: null,
        updatedToken: null,
      };
    });
  },
};

type AshbyJob = {
  id: string;
  title: string;
  location?: string;
  secondaryLocations?: Array<{ location?: string }>;
  isListed?: boolean;
  isRemote?: boolean | null;
  publishedAt?: string;
  jobUrl: string;
  applyUrl: string;
  descriptionPlain?: string;
  descriptionHtml?: string;
  address?: { postalAddress?: { addressCountry?: string } };
};
const ashby: Feed = {
  async list(token) {
    const body = await getJson<{ jobs: AshbyJob[] }>(
      `https://api.ashbyhq.com/posting-api/job-board/${slug(token)}`,
    );
    return body.jobs
      .filter((job) => job.isListed !== false)
      .map((job) => {
        const places = [
          job.location,
          ...(job.secondaryLocations ?? []).map((place) => place.location),
        ].filter(Boolean) as string[];
        const country = job.address?.postalAddress?.addressCountry;
        if (country && !places.join().includes(country)) places.push(country);
        if (job.isRemote && !/remote/i.test(places.join()))
          places.push("Remote");
        return {
          jobId: job.id,
          employer: null,
          title: job.title.trim(),
          location: places.join("; "),
          url: job.jobUrl,
          applyUrl: job.applyUrl,
          description:
            job.descriptionPlain?.trim() ||
            htmlToText(job.descriptionHtml ?? ""),
          postedAt: iso(job.publishedAt),
          deadlineAt: null,
          updatedToken: null,
        };
      });
  },
};

type SmartJob = {
  id: string;
  name: string;
  refNumber?: string;
  releasedDate?: string;
  company?: { name?: string };
  location?: { city?: string; country?: string; remote?: boolean };
};
const smartrecruiters: Feed = {
  async list(token) {
    const jobs: SmartJob[] = [];
    for (let offset = 0; offset < 1000; offset += 100) {
      const page = await getJson<{ totalFound: number; content: SmartJob[] }>(
        `https://api.smartrecruiters.com/v1/companies/${slug(token)}/postings?country=in&limit=100&offset=${offset}`,
      );
      jobs.push(...page.content);
      if (jobs.length >= page.totalFound || page.content.length === 0) break;
    }
    return jobs.map((job) => ({
      jobId: job.id,
      employer: job.company?.name ?? null,
      title: job.name.trim(),
      location: [
        job.location?.city,
        "India",
        job.location?.remote ? "Remote" : "",
      ]
        .filter(Boolean)
        .join(", "),
      url: `https://jobs.smartrecruiters.com/${slug(token)}/${job.id}`,
      applyUrl: `https://jobs.smartrecruiters.com/${slug(token)}/${job.id}`,
      description: null,
      postedAt: iso(job.releasedDate),
      deadlineAt: null,
      updatedToken: job.releasedDate ?? null,
    }));
  },
  async detail(token, jobId) {
    const job = await getJson<{
      jobAd?: { sections?: Record<string, { title?: string; text?: string }> };
    }>(
      `https://api.smartrecruiters.com/v1/companies/${slug(token)}/postings/${slug(jobId)}`,
    );
    return {
      description: Object.values(job.jobAd?.sections ?? {})
        .map(
          (section) =>
            `${section.title ?? ""}\n${htmlToText(section.text ?? "")}`,
        )
        .join("\n\n")
        .trim(),
      questions: null,
    };
  },
};

type JobicyJob = {
  id: number;
  url: string;
  jobTitle: string;
  companyName: string;
  jobGeo?: string;
  jobDescription?: string;
  pubDate?: string;
  expiryDate?: string;
};
/** Jobicy asks for credit and a direct link. Both are shown on each job. */
const jobicy: Feed = {
  async list(token) {
    const body = await getJson<{ jobs?: JobicyJob[] }>(
      `https://jobicy.com/api/v2/remote-jobs?count=100&geo=${slug(token)}`,
    );
    return (body.jobs ?? []).map((job) => ({
      jobId: String(job.id),
      employer: job.companyName,
      title: htmlToText(job.jobTitle),
      location: `Remote, ${job.jobGeo ?? "place not stated"}`,
      url: job.url,
      applyUrl: job.url,
      description: htmlToText(job.jobDescription ?? ""),
      postedAt: iso(job.pubDate),
      deadlineAt: iso(job.expiryDate),
      updatedToken: null,
    }));
  },
};

const FEEDS: Partial<Record<SourceKind, Feed>> = {
  greenhouse,
  lever,
  ashby,
  smartrecruiters,
  jobicy,
};
export function feedFor(kind: SourceKind): Feed {
  const feed = FEEDS[kind];
  if (!feed) throw new Error("This source cannot be scanned");
  return feed;
}
