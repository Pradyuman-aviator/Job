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
