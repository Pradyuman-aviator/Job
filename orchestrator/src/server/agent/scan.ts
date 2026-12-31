/**
 * Scanning and the life of an opening. A source that fails leaves its jobs
 * untouched: "could not check" is never recorded as "nothing open".
 */
import { createHash } from "node:crypto";
import { logger } from "@infra/logger";
import { sanitizeUnknown } from "@infra/sanitize";
import type {
  AgentSource,
  FormQuestion,
  Opening,
  ScanStatus,
  SourceKind,
  SourceState,
} from "@shared/agent-types";
import { readPlace } from "./eligibility";
import { feedFor, type RawOpening } from "./feeds";
import { readFamily, titleKey } from "./fit";
import {
  all,
  get,
  insert,
  inTransaction,
  newId,
  nowIso,
  patch,
  type Row,
  readKv,
  run,
  tenant,
  writeKv,
} from "./store";
import { cleanEmployer } from "./text";

export type SourceRow = {
  id: string;
  kind: SourceKind;
  token: string;
  label: string;
  added_via: string;
  last_count: number | null;
};

export function toOpening(row: Row): Opening {
  return {
    id: String(row.id),
    key: String(row.key),
    sourceId: row.source_id as string | null,
    sourceKind: row.source_kind as SourceKind,
    sourceLabel: String(row.source_label),
    employer: String(row.employer),
    requisitionId: row.requisition_id as string | null,
    title: String(row.title),
    location: String(row.location),
    url: String(row.url),
    applyUrl: String(row.apply_url),
    description: String(row.description),
    postedAt: row.posted_at as string | null,
    firstSeenAt: String(row.first_seen_at),
    changedAt: row.changed_at as string | null,
    verifiedAt: row.verified_at as string | null,
    closedAt: row.closed_at as string | null,
    deadlineAt: row.deadline_at as string | null,
    state: row.state as Opening["state"],
    route: row.route as Opening["route"],
    decision: row.decision as Opening["decision"],
    decidedAt: row.decided_at as string | null,
    laterUntil: row.later_until as string | null,
    changeNote: row.change_note as string | null,
    firstShownOn: row.first_shown_on as string | null,
    repostOf: row.repost_of as string | null,
    questions: row.questions
      ? (JSON.parse(String(row.questions)) as FormQuestion[])
      : null,
  };
}

export function getOpening(id: string): Opening | null {
  const row = get(
    "SELECT * FROM agent_openings WHERE id=? AND tenant_id=?",
    id,
    tenant(),
  );
  return row ? toOpening(row) : null;
}

const flat = (text: string) => text.toLowerCase().replace(/\s+/g, " ").trim();
export const materialOf = (raw: {
  title: string;
  location: string;
  description: string;
  deadlineAt: string | null;
}) =>
  createHash("sha1")
    .update(
      [
        flat(raw.title),
        flat(raw.location),
        flat(raw.description),
        raw.deadlineAt,
      ].join("|"),
    )
    .digest("hex");

function describeChange(
  old: Row,
  raw: RawOpening,
  description: string,
): string {
  const parts: string[] = [];
  if (flat(String(old.title)) !== flat(raw.title))
    parts.push(`Title was “${old.title}”`);
  if (flat(String(old.location)) !== flat(raw.location))
    parts.push(`Location was ${old.location || "not stated"}`);
  if ((old.deadline_at ?? null) !== raw.deadlineAt)
    parts.push("Deadline changed");
  if (flat(String(old.description)) !== flat(description))
    parts.push("Description edited");
  return parts.join(". ");
}

/** Feeds that carry many employers keep their own name. */
const MANY_EMPLOYERS: SourceKind[] = ["jobicy", "freehire"];
/** Jobs asked about one by one in a single scan. */
const ASK_LIMIT = 150;

export type ReadDetail = (raw: RawOpening) => Promise<{
  description: string;
  questions: FormQuestion[] | null;
  deadlineAt?: string | null;
}>;

/** Keeps India and remote openings. Others are counted, not stored. */
export const isRelevant = (raw: RawOpening) =>
  readPlace(raw.location) !== "elsewhere";

export async function recordScan(
  source: SourceRow,
  raws: RawOpening[],
  readDetail?: ReadDetail,
  stillOpen?: (jobId: string) => Promise<boolean>,
): Promise<{ added: number; changed: number; closed: number }> {
  const now = nowIso();
  const kept = raws.filter(isRelevant);
  const known = new Map(
    all(
      "SELECT * FROM agent_openings WHERE tenant_id=? AND source_id=?",
      tenant(),
      source.id,
    ).map((row) => [String(row.key), row]),
  );
  const keyOf = (raw: RawOpening) =>
    raw.key ?? `${source.kind}:${source.token.toLowerCase()}:${raw.jobId}`;

  // Read full text first, outside the transaction, only where it is needed.
  const full = new Map<string, Awaited<ReturnType<ReadDetail>>>();
  const wanted = kept.filter((raw) => {
    if (raw.description !== null || !readDetail) return false;
    if (readFamily(raw.title).family === "off") return false;
    const old = known.get(keyOf(raw));
    return !old || !old.description || old.updated_token !== raw.updatedToken;
  });
  const failed = new Set<string>();
  await eachLimited(wanted, 4, async (raw) => {
    try {
      full.set(keyOf(raw), await (readDetail as ReadDetail)(raw));
    } catch {
      // Without the text the job stays "not read" and is retried next time.
      failed.add(keyOf(raw));
    }
  });

  // Leaving a windowed list proves nothing, so ask about those jobs directly.
  const listed = new Set(kept.map(keyOf));
  const asked = new Map<string, boolean>();
  if (stillOpen)
    await eachLimited(
      [...known]
        .filter(([key, row]) => !listed.has(key) && row.state !== "closed")
        .sort(([, a], [, b]) =>
          String(a.verified_at).localeCompare(String(b.verified_at)),
        )
        .slice(0, ASK_LIMIT),
      3,
      async ([key, row]) => {
        try {
          asked.set(key, await stillOpen(String(row.requisition_id)));
        } catch {
          // Could not check, so nothing is changed.
        }
      },
    );

  // An employer's own board is the better copy of the same job.
  const onBoards = new Set(
    source.kind === "freehire"
      ? all(
          "SELECT employer,title FROM agent_openings WHERE tenant_id=? AND source_kind<>'freehire' AND state<>'closed'",
          tenant(),
        ).map((row) => titleKey(String(row.employer), String(row.title)))
      : [],
  );

  let added = 0;
  let changed = 0;
  let closed = 0;
  const seen = new Set<string>();
  inTransaction(() => {
    for (const raw of kept) {
      const key = keyOf(raw);
      if (seen.has(key)) continue;
      seen.add(key);
      const old =
        known.get(key) ??
        get(
          "SELECT * FROM agent_openings WHERE tenant_id=? AND key=?",
          tenant(),
          key,
        );
      if (!old && onBoards.has(titleKey(raw.employer ?? "", raw.title)))
        continue;
      const detail = full.get(key);
      const description =
        raw.description ??
        detail?.description ??
        String(old?.description ?? "");
      const deadlineAt = raw.deadlineAt ?? detail?.deadlineAt ?? null;
      const material = materialOf({ ...raw, description, deadlineAt });
      const token = failed.has(key) ? null : raw.updatedToken;
      if (!old) {
        insert("agent_openings", {
          id: newId(),
          tenant_id: tenant(),
          key,
          source_id: source.id,
          source_kind: source.kind,
          source_label: source.label,
          employer: raw.employer ?? source.label,
          requisition_id: raw.jobId,
          title: raw.title,
          location: raw.location,
          url: raw.url,
          apply_url: raw.applyUrl,
          description,
          posted_at: raw.postedAt,
          first_seen_at: now,
          verified_at: now,
          deadline_at: deadlineAt,
          state: "open",
          route:
            source.added_via === "seed" || source.added_via === "you"
              ? "watched"
              : "unfamiliar",
          material,
          questions: detail?.questions
            ? JSON.stringify(detail.questions)
            : null,
          updated_token: token,
          repost_of: findRepost(raw.employer ?? source.label, raw, key),
        });
        added += 1;
        continue;
      }
      const reopened = old.state === "closed";
      // Text that was missing before is a first read, not an employer edit.
      const firstRead = !old.description && Boolean(description);
      const edited = old.material !== material && !firstRead;
      if (edited || reopened) changed += 1;
      patch("agent_openings", String(old.id), {
        title: raw.title,
        location: raw.location,
        url: raw.url,
        apply_url: raw.applyUrl,
        description,
        deadline_at: deadlineAt,
        posted_at: raw.postedAt ?? old.posted_at,
        verified_at: now,
        closed_at: null,
        state: "open",
        missed: 0,
        material,
        updated_token: token,
        ...(detail?.questions
          ? { questions: JSON.stringify(detail.questions) }
          : {}),
        ...(edited || reopened
          ? {
              changed_at: now,
              change_note: reopened
                ? "Opened again after closing"
                : describeChange(old, { ...raw, deadlineAt }, description),
            }
          : {}),
      });
    }
    for (const [key, row] of known) {
      if (seen.has(key) || row.state === "closed") continue;
      if (stillOpen) {
        const open = asked.get(key);
        if (open === undefined) continue;
        if (!open) closed += 1;
        patch(
          "agent_openings",
          String(row.id),
          open
            ? { missed: 0, state: "open", verified_at: now }
            : { state: "closed", closed_at: now },
        );
        continue;
      }
      const missed = Number(row.missed) + 1;
      if (missed >= 2) closed += 1;
      patch("agent_openings", String(row.id), {
        missed,
        state: missed >= 2 ? "closed" : "unconfirmed",
        closed_at: missed >= 2 ? now : null,
      });
    }
  });
  return { added, changed, closed };
}

function findRepost(
  employer: string,
  raw: RawOpening,
  key: string,
): string | null {
  const since = new Date(Date.now() - 150 * 86_400_000).toISOString();
  const wanted = titleKey(employer, raw.title);
  const match = all(
    "SELECT id,title,location FROM agent_openings WHERE tenant_id=? AND employer=? AND state='closed' AND closed_at>? AND key<>?",
    tenant(),
    employer,
    since,
    key,
  ).find(
    (row) =>
      titleKey(employer, String(row.title)) === wanted &&
      flat(String(row.location)) === flat(raw.location),
  );
  return match ? String(match.id) : null;
}

export async function eachLimited<T>(
  items: T[],
  limit: number,
  work: (item: T) => Promise<void>,
): Promise<void> {
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const item = items[next];
        next += 1;
        await work(item);
      }
    }),
  );
}

export async function scanSource(source: SourceRow): Promise<number> {
  const attempt = nowIso();
  try {
    const feed = feedFor(source.kind);
    const raws = (await feed.list(source.token)).map((raw) =>
      raw.employer ? { ...raw, employer: cleanEmployer(raw.employer) } : raw,
    );
    if (raws.length === 0 && (source.last_count ?? 0) > 3) {
      // A full board that is suddenly empty is more often a fault than news.
      patch("agent_sources", source.id, {
        last_attempt_at: attempt,
        health: "suspicious",
        last_error: `Listed ${source.last_count} jobs before and none now. Nothing was closed.`,
      });
      return 0;
    }
    const detail = feed.detail;
    const result = await recordScan(
      source,
      raws,
      detail && ((raw) => detail(source.token, raw.jobId)),
      feed.stillOpen,
    );
    const name = raws.find((raw) => raw.employer)?.employer;
    patch("agent_sources", source.id, {
      last_attempt_at: attempt,
      last_success_at: nowIso(),
      health: "ok",
      last_error: null,
      last_count: raws.length,
      ...(name && !MANY_EMPLOYERS.includes(source.kind) ? { label: name } : {}),
    });
    return result.added;
  } catch (error) {
    patch("agent_sources", source.id, {
      last_attempt_at: attempt,
      health: "failed",
      last_error:
        error instanceof Error ? error.message.slice(0, 200) : "Unknown error",
    });
    throw error;
  }
}

const status: ScanStatus = {
  running: false,
  startedAt: null,
  finishedAt: null,
  done: 0,
  total: 0,
  found: 0,
  failed: 0,
};
export const scanStatus = (): ScanStatus =>
  status.startedAt
    ? { ...status }
    : { ...status, ...readKv("last_scan", {}), running: false };

export async function scanAll(): Promise<void> {
  if (status.running) return;
  const sources = all(
    "SELECT * FROM agent_sources WHERE tenant_id=? AND state='watching' ORDER BY COALESCE(last_attempt_at,'')",
    tenant(),
  ) as unknown as SourceRow[];
  Object.assign(status, {
    running: true,
    startedAt: nowIso(),
    finishedAt: null,
    done: 0,
    total: sources.length,
    found: 0,
    failed: 0,
  });
  try {
    await eachLimited(sources, 6, async (source) => {
      try {
        status.found += await scanSource(source);
      } catch (error) {
        status.failed += 1;
        logger.warn("Job Agent source failed", {
          source: `${source.kind}:${source.token}`,
          error: sanitizeUnknown(error),
        });
      }
      status.done += 1;
    });
    expireOld();
  } finally {
    status.running = false;
    status.finishedAt = nowIso();
    writeKv("last_scan", status);
  }
}

/** Deadlines pass even when the board is slow to remove the job. */
export function expireOld(now = nowIso()): void {
  run(
    "UPDATE agent_openings SET state='closed', closed_at=? WHERE tenant_id=? AND state<>'closed' AND deadline_at IS NOT NULL AND deadline_at<?",
    now,
    tenant(),
    now,
  );
}

export function addSource(
  kind: SourceKind,
  token: string,
  label: string,
  via: string,
  state: SourceState = "watching",
): string {
  const clean = token.trim().toLowerCase();
  const old = get(
    "SELECT id FROM agent_sources WHERE tenant_id=? AND kind=? AND token=?",
    tenant(),
    kind,
    clean,
  );
  if (old) return String(old.id);
  const id = newId();
  insert("agent_sources", {
    id,
    tenant_id: tenant(),
    kind,
    token: clean,
    label,
    state,
    added_via: via,
    added_at: nowIso(),
  });
  return id;
}

export function getSource(id: string): SourceRow | null {
  return (
    (get(
      "SELECT * FROM agent_sources WHERE id=? AND tenant_id=?",
      id,
      tenant(),
    ) as unknown as SourceRow) ?? null
  );
}

export function listSources(): AgentSource[] {
  return all(
    `SELECT s.*,
      SUM(CASE WHEN o.state<>'closed' THEN 1 ELSE 0 END) openings,
      SUM(CASE WHEN o.first_shown_on IS NOT NULL THEN 1 ELSE 0 END) shown,
      SUM(CASE WHEN o.decision='pursue' THEN 1 ELSE 0 END) pursued
     FROM agent_sources s
     LEFT JOIN agent_openings o ON o.source_id=s.id AND o.tenant_id=s.tenant_id
     WHERE s.tenant_id=? GROUP BY s.id ORDER BY s.label COLLATE NOCASE`,
    tenant(),
  ).map((row) => ({
    id: String(row.id),
    kind: row.kind as SourceKind,
    token: String(row.token),
    label: String(row.label),
    state: row.state as SourceState,
    health: row.health as AgentSource["health"],
    lastAttemptAt: row.last_attempt_at as string | null,
    lastSuccessAt: row.last_success_at as string | null,
    lastError: row.last_error as string | null,
    lastCount: row.last_count as number | null,
    addedVia: String(row.added_via),
    addedAt: String(row.added_at),
    openings: Number(row.openings ?? 0),
    shown: Number(row.shown ?? 0),
    pursued: Number(row.pursued ?? 0),
  }));
}
