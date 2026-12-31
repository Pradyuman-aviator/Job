/**
 * Turns a resume into separate proof items. Nothing imported counts as
 * evidence until the user confirms it.
 */
import type { LinkStatus, ProofItem, ProofStatus } from "@shared/agent-types";
import { domainsIn, skillsIn } from "./fit";
import { publicFetch } from "./net";
import {
  all,
  get,
  insert,
  newId,
  nowIso,
  patch,
  type Row,
  readKv,
  run,
  tenant,
  writeKv,
} from "./store";

export type ParsedProof = { group: string; text: string; url: string | null };
export type ParsedResume = { items: ParsedProof[]; listed: string[] };

function readBraces(tex: string, from: number): [string, number] | null {
  let at = from;
  while (/\s/.test(tex[at] ?? "")) at += 1;
  if (tex[at] !== "{") return null;
  let depth = 0;
  for (let i = at; i < tex.length; i += 1) {
    if (tex[i] === "\\") {
      i += 1;
      continue;
    }
    if (tex[i] === "{") depth += 1;
    if (tex[i] === "}") {
      depth -= 1;
      if (depth === 0) return [tex.slice(at + 1, i), i + 1];
    }
  }
  return null;
}
