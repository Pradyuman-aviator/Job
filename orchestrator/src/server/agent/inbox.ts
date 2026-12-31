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
