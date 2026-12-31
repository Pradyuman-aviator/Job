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

