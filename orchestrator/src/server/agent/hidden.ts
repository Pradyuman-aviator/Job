/** Employers the person never wants to see. Their jobs stay stored, unseen. */
import type { HiddenEmployer } from "@shared/agent-types";
import { nowIso, readKv, writeKv } from "./store";
import { cleanEmployer } from "./text";

const KEY = "hidden_employers";

/** The whole name must match, so hiding "Meta" does not hide "Metabase". */
export function employerKey(name: string): string {
  return cleanEmployer(name)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export function listHidden(): HiddenEmployer[] {
  return readKv<HiddenEmployer[]>(KEY, []);
}
export function hiddenKeys(): Set<string> {
  return new Set(listHidden().map((item) => employerKey(item.name)));
}

export function hideEmployer(name: string, hidden: boolean): HiddenEmployer[] {
  const key = employerKey(name);
  if (!key) throw new Error("Write the company's name");
  const rest = listHidden().filter((item) => employerKey(item.name) !== key);
  const next = hidden
    ? [{ name: cleanEmployer(name), at: nowIso() }, ...rest]
    : rest;
  writeKv(KEY, next);
  return next;
}
