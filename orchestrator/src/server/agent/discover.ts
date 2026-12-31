/** Finds employers you did not name, and reads single links you paste. */
import type { SourceKind } from "@shared/agent-types";
import { readLevel, readPlace, readYears } from "./eligibility";
import { feedFor, type RawOpening } from "./feeds";
import { readFamily } from "./fit";
import { readJobAddress } from "./identity";
import { getJson, publicFetch } from "./net";
import type { Toolbox } from "./qwen";
import {
  addSource,
  eachLimited,
  getSource,
  isRelevant,
  materialOf,
  recordScan,
} from "./scan";
import {
  get,
  insert,
  newId,
  nowIso,
  readKv,
  run,
  tenant,
  writeKv,
} from "./store";
import { decodeEntities, htmlToText } from "./text";

type Board = { kind: SourceKind; token: string; via: string };

/** Employer boards linked from Hacker News "Who is hiring?" posts. */
async function fromHackerNews(): Promise<Board[]> {
  const threads = await getJson<{
    hits: Array<{ objectID: string; title: string }>;
  }>(
    "https://hn.algolia.com/api/v1/search_by_date?tags=story,author_whoishiring&hitsPerPage=6",
  );
  const thread = threads.hits.find((hit) => /who is hiring/i.test(hit.title));
  if (!thread) return [];
  const posts = await getJson<{ hits: Array<{ comment_text?: string }> }>(
    `https://hn.algolia.com/api/v1/search_by_date?tags=comment,story_${thread.objectID}&hitsPerPage=1000`,
  );
  const found: Board[] = [];
  for (const post of posts.hits) {
    const text = decodeEntities(post.comment_text ?? "");
    for (const [url] of text.matchAll(/https?:\/\/[^\s"'<>)]+/g)) {
      try {
        const board = readJobAddress(url).board;
        if (board) found.push({ ...board, via: "Hacker News, Who is hiring" });
      } catch {
        // Not a usable link.
      }
    }
  }
  return found;
}

type YcCompany = {
  name: string;
  slug: string;
  website?: string;
  isHiring?: boolean;
  all_locations?: string;
};
/** Hiring Y Combinator companies with an Indian presence. */
export async function listYcIndia(): Promise<YcCompany[]> {
  const companies = await getJson<YcCompany[]>(
    "https://yc-oss.github.io/api/companies/all.json",
    40_000,
  );
  return companies.filter(
    (item) => item.isHiring && /india/i.test(item.all_locations ?? ""),
  );
}
async function fromYc(): Promise<Board[]> {
  return (await listYcIndia()).flatMap((item) =>
    (["ashby", "greenhouse", "lever"] as const).map((kind) => ({
      kind,
      token: item.slug,
      via: "Y Combinator, India",
    })),
  );
}

const isPromising = (raw: RawOpening) =>
  isRelevant(raw) &&
  readFamily(raw.title).family !== "off" &&
  readLevel(raw.title) !== "senior" &&
  (readPlace(raw.location) === "india" || readLevel(raw.title) === "early") &&
  (readYears(raw.description ?? "")?.years ?? 0) <= 2;

export async function discoverEmployers(
  limit = 90,
): Promise<{ checked: number; added: number }> {
  const lists = await Promise.allSettled([fromHackerNews(), fromYc()]);
  const tried = readKv<Record<string, string>>("discovery_tried", {});
  const again = new Date(Date.now() - 21 * 86_400_000).toISOString();
  const boards = new Map<string, Board>();
  for (const list of lists)
    if (list.status === "fulfilled")
      for (const board of list.value) {
        const key = `${board.kind}:${board.token}`;
        const known = get(
          "SELECT id FROM agent_sources WHERE tenant_id=? AND kind=? AND token=?",
          tenant(),
          board.kind,
          board.token,
        );
        if (!known && !(tried[key] > again)) boards.set(key, board);
      }
  let added = 0;
  const batch = [...boards].slice(0, limit);
  await eachLimited(batch, 6, async ([key, board]) => {
    try {
      const raws = await feedFor(board.kind).list(board.token);
      if (raws.some(isPromising)) {
        const label =
          raws.find((raw) => raw.employer)?.employer ?? prettify(board.token);
        const id = addSource(board.kind, board.token, label, board.via);
        const source = getSource(id);
        const feed = feedFor(board.kind);
        const detail = feed.detail;
        if (source)
          await recordScan(
            source,
            raws,
            detail && ((raw) => detail(board.token, raw.jobId)),
          );
        run(
          "UPDATE agent_sources SET health='ok', last_attempt_at=?, last_success_at=?, last_count=? WHERE id=?",
          nowIso(),
          nowIso(),
          raws.length,
          id,
        );
        added += 1;
      }
      tried[key] = nowIso();
    } catch (error) {
      // Only a clear "no such board" is remembered. Outages are retried.
      if (error instanceof Error && error.message.includes("404"))
        tried[key] = nowIso();
    }
  });
  writeKv("discovery_tried", tried);
  writeKv("last_discovery", nowIso());
  return { checked: batch.length, added };
}

export const prettify = (token: string) =>
  token
    .replace(/[-_]+/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());

type JsonLd = {
  "@type"?: string | string[];
  "@graph"?: JsonLd[];
  title?: string;
  description?: string;
  datePosted?: string;
  validThrough?: string;
  identifier?: { value?: string | number } | string;
  hiringOrganization?: { name?: string } | string;
  jobLocationType?: string;
  jobLocation?: JsonLdPlace | JsonLdPlace[];
};
type JsonLdPlace = {
  address?: {
    addressLocality?: string;
    addressRegion?: string;
    addressCountry?: string | { name?: string };
  };
};

export function readJobPosting(html: string) {
  for (const [, block] of html.matchAll(
    /<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi,
  )) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(block);
    } catch {
      continue;
    }
    const nodes = (Array.isArray(parsed) ? parsed : [parsed]) as JsonLd[];
    const job = nodes
      .flatMap((node) => [node, ...(node["@graph"] ?? [])])
      .find((node) => [node["@type"]].flat().includes("JobPosting"));
    if (!job) continue;
    const places = [job.jobLocation ?? []].flat().map(({ address }) => {
      const country = address?.addressCountry;
      return [
        address?.addressLocality,
        address?.addressRegion,
        (typeof country === "string" ? country : country?.name)?.replace(
          /^IN$/,
          "India",
        ),
      ]
        .filter(Boolean)
        .join(", ");
    });
    if (job.jobLocationType === "TELECOMMUTE") places.push("Remote");
    const organisation = job.hiringOrganization;
    return {
      title: htmlToText(job.title ?? ""),
      employer:
        (typeof organisation === "string"
          ? organisation
          : organisation?.name) ?? "",
      location: places.filter(Boolean).join("; "),
      description: htmlToText(job.description ?? ""),
      postedAt: toIso(job.datePosted),
      deadlineAt: toIso(job.validThrough),
      requisitionId:
        typeof job.identifier === "object"
          ? String(job.identifier?.value ?? "") || null
          : (job.identifier ?? null),
    };
  }
  return null;
}
const toIso = (value?: string) => {
  const date = new Date(value ?? "");
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
};

export type ManualInput = {
  url: string;
  title?: string;
  employer?: string;
  location?: string;
  description?: string;
};
export type ManualResult =
  | { status: "added" | "known"; id: string }
  | {
      status: "needs_text";
      reason: string;
      title: string;
      employer: string;
      location: string;
    };

/** The page text comes from the crawler as it is. No model rewrites it. */
async function readWithCrawler(
  crawler: Toolbox,
  url: string,
): Promise<{ description?: string }> {
  const result = await crawler
    .call("scrape", { url, max_chars: 20_000 })
    .catch(() => null);
  if (!result?.ok) return {};
  const { text } = JSON.parse(result.text) as { text?: string };
  return text && text.length > 300 ? { description: text } : {};
}

export async function addLink(
  input: ManualInput,
  sourceLabel = "Added by you",
  crawler: Toolbox | null = null,
): Promise<ManualResult> {
  const address = readJobAddress(input.url);
  const known = get(
    "SELECT opening_id id FROM agent_aliases WHERE tenant_id=? AND url=? UNION SELECT id FROM agent_openings WHERE tenant_id=? AND (key=? OR url=?)",
    tenant(),
    address.url,
    tenant(),
    address.key,
    address.url,
  );
  if (known) return { status: "known", id: String(known.id) };

  let read: Omit<
    Partial<NonNullable<ReturnType<typeof readJobPosting>>>,
    never
  > = {};
  let reason = "This page does not share its job details with apps.";
  let applyUrl = address.url;
  let kind: SourceKind = "manual";
  try {
    if (address.board && address.jobId) {
      const feed = feedFor(address.board.kind);
      const raw = (await feed.list(address.board.token)).find(
        (item) => item.jobId === address.jobId,
      );
      if (raw) {
        kind = address.board.kind;
        applyUrl = raw.applyUrl;
        read = {
          ...raw,
          employer: raw.employer ?? prettify(address.board.token),
          description:
            raw.description ??
            (await feed.detail?.(address.board.token, address.jobId))
              ?.description ??
            "",
          requisitionId: raw.jobId,
        };
      } else reason = "The employer's board no longer lists this job.";
    } else {
      const response = await publicFetch(address.url);
      if (response.ok) read = readJobPosting(await response.text()) ?? {};
      else reason = `The page answered with ${response.status}.`;
    }
  } catch (error) {
    reason = error instanceof Error ? error.message : reason;
  }
  if (!read.description && crawler)
    read = { ...read, ...(await readWithCrawler(crawler, address.url)) };
  const title = input.title || read.title || "";
  const employer = input.employer || read.employer || "";
  const location = input.location || read.location || "";
  const description = input.description || read.description || "";
  if (!title || !employer || !description)
    return { status: "needs_text", reason, title, employer, location };

  const id = newId();
  const deadlineAt = read.deadlineAt ?? null;
  insert("agent_openings", {
    id,
    tenant_id: tenant(),
    key: address.key,
    source_id: null,
    source_kind: kind,
    source_label: sourceLabel,
    employer,
    requisition_id: read.requisitionId ?? address.jobId,
    title,
    location,
    url: address.url,
    apply_url: applyUrl,
    description,
    posted_at: read.postedAt ?? null,
    first_seen_at: nowIso(),
    verified_at: read.description ? nowIso() : null,
    deadline_at: deadlineAt,
    state: read.description ? "open" : "unconfirmed",
    route: crawler ? "unfamiliar" : "manual",
    material: materialOf({ title, location, description, deadlineAt }),
  });
  return { status: "added", id };
}
