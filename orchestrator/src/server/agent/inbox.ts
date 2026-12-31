/** Job email: what it is, when it is due, and which application it is about. */
import type { InboxItem, InboxKind, Opening } from "@shared/agent-types";
import { readDeadline } from "./deadlines";
import { toOpening } from "./scan";
import { all, get, insert, newId, patch, type Row, sql, tenant } from "./store";
import { normalizeName, normalizeTitle } from "./text";

const KINDS: Array<[InboxKind, RegExp]> = [
  [
    "assessment",
    /\b(?:assessment|coding (?:test|challenge|round)|online test|hackerrank|hackerearth|codility|codesignal|mettl|take[- ]home)\b/i,
  ],
  [
    "offer",
    /\b(?:offer letter|pleased to offer|job offer|internship offer)\b/i,
  ],
  [
    "rejection",
    /\b(?:unfortunately|not (?:be )?(?:moving|proceeding|progress\w*) (?:forward|ahead|further)|not (?:been )?(?:selected|shortlisted)|other candidates|regret to inform)\b/i,
  ],
  [
    "interview",
    /\b(?:interview|schedule a (?:call|chat)|speak with you|phone screen)\b/i,
  ],
  [
    "receipt",
    /\b(?:thank(?:s| you) for (?:applying|your application|your interest)|(?:we(?:'ve| have) )?received your application|application (?:was )?(?:received|submitted))\b/i,
  ],
];
export const readKind = (text: string): InboxKind =>
  KINDS.find(([, pattern]) => pattern.test(text))?.[0] ?? "other";

/**
 * Finds openings an email could be about. It links one only when the
 * requisition matches or exactly one application fits. Otherwise you choose.
 */
export function matchOpenings(
  text: string,
  openings: Opening[],
): { openingId: string | null; candidates: Opening[] } {
  const flat = ` ${normalizeName(text)} `;
  const byId = openings.filter(
    (item) =>
      item.requisitionId &&
      item.requisitionId.length >= 5 &&
      text.includes(item.requisitionId),
  );
  if (byId.length === 1) return { openingId: byId[0].id, candidates: [] };
  const named = openings.filter((item) => {
    const name = normalizeName(item.employer);
    return name.length > 1 && flat.includes(` ${name} `);
  });
  if (named.length === 1) return { openingId: named[0].id, candidates: [] };
  const body = normalizeTitle(text);
  const titled = named.filter((item) =>
    body.includes(normalizeTitle(item.title)),
  );
  if (titled.length === 1) return { openingId: titled[0].id, candidates: [] };
  return {
    openingId: null,
    candidates: (titled.length > 1 ? titled : named).slice(0, 8),
  };
}

const applied = () =>
  all(
    `SELECT o.* FROM agent_openings o WHERE o.tenant_id=? AND
     (o.decision='pursue' OR EXISTS (SELECT 1 FROM agent_submissions s WHERE s.opening_id=o.id AND s.tenant_id=o.tenant_id))`,
    tenant(),
  ).map(toOpening);

export function addEmail(input: {
  subject: string;
  body: string;
  receivedAt: string;
  externalId?: string | null;
}): string | null {
  if (input.externalId) {
    const old = get(
      "SELECT id FROM agent_inbox WHERE tenant_id=? AND external_id=?",
      tenant(),
      input.externalId,
    );
    if (old) return null;
  }
  const text = `${input.subject}\n${input.body}`;
  const kind = readKind(text);
  const due =
    kind === "receipt" || kind === "rejection"
      ? null
      : readDeadline(text, input.receivedAt);
  const match = matchOpenings(text, applied());
  const id = newId();
  insert("agent_inbox", {
    id,
    tenant_id: tenant(),
    kind,
    subject: input.subject,
    body: input.body.slice(0, 20_000),
    received_at: input.receivedAt,
    due_at: due?.at ?? null,
    due_text: due?.text ?? null,
    due_zone: due?.zone ?? null,
    opening_id: match.openingId,
    candidates: JSON.stringify(match.candidates.map((item) => item.id)),
    done: 0,
    external_id: input.externalId ?? null,
  });
  return id;
}

/** Copies job email that JobOps' own Gmail sync has already fetched. */
export function pullFromJobOps(): number {
  const rows = sql()
    .prepare(
      `SELECT id, subject, snippet, sender_name, received_at FROM post_application_messages
       WHERE tenant_id=? AND relevance_decision='relevant' ORDER BY received_at DESC LIMIT 200`,
    )
    .all(tenant()) as Row[];
  let added = 0;
  for (const row of rows)
    if (
      addEmail({
        subject: String(row.subject),
        body: `${row.sender_name ?? ""}\n${row.snippet}`,
        receivedAt: new Date(Number(row.received_at)).toISOString(),
        externalId: `jobops:${row.id}`,
      })
    )
      added += 1;
  return added;
}

export function listInbox(): InboxItem[] {
  return all(
    "SELECT * FROM agent_inbox WHERE tenant_id=? ORDER BY done, due_at IS NULL, due_at, received_at DESC LIMIT 200",
    tenant(),
  ).map((row) => ({
    id: String(row.id),
    kind: row.kind as InboxKind,
    subject: String(row.subject),
    body: String(row.body),
    receivedAt: String(row.received_at),
    dueAt: row.due_at as string | null,
    dueText: row.due_text as string | null,
    dueZone: row.due_zone as string | null,
    openingId: row.opening_id as string | null,
    candidates: (JSON.parse(String(row.candidates)) as string[]).flatMap(
      (id) => {
        const found = get(
          "SELECT id,title,location FROM agent_openings WHERE id=? AND tenant_id=?",
          id,
          tenant(),
        );
        return found
          ? [
              {
                id: String(found.id),
                title: String(found.title),
                location: String(found.location),
              },
            ]
          : [];
      },
    ),
    done: Boolean(row.done),
  }));
}

export function updateInbox(
  id: string,
  change: { openingId?: string; done?: boolean },
): void {
  patch("agent_inbox", id, {
    ...(change.openingId
      ? { opening_id: change.openingId, candidates: "[]" }
      : {}),
    ...(change.done === undefined ? {} : { done: change.done ? 1 : 0 }),
  });
}
