/** Finds employers you did not name, and reads single links you paste. */
import type { SourceKind } from "@shared/agent-types";
import { readLevel, readPlace, readYears } from "./eligibility";
import { feedFor, type RawOpening } from "./feeds";
import { readFamily } from "./fit";
import { readJobAddress } from "./identity";
import { getJson, publicFetch } from "./net";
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

/** Hiring Y Combinator companies with an Indian presence. */
async function fromYc(): Promise<Board[]> {
  const companies = await getJson<
    Array<{ slug: string; isHiring?: boolean; all_locations?: string }>
  >("https://yc-oss.github.io/api/companies/all.json", 40_000);
  return companies
    .filter((item) => item.isHiring && /india/i.test(item.all_locations ?? ""))
    .flatMap((item) =>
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

