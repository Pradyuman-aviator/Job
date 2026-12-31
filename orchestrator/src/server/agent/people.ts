/** People you already know. The app drafts; you send. */
import type { Contact } from "@shared/agent-types";
import {
  all,
  get,
  insert,
  logEvent,
  newId,
  nowIso,
  patch,
  type Row,
  run,
  tenant,
} from "./store";
import { normalizeName } from "./text";

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === ",") {
      row.push(cell);
      cell = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[i + 1] === "\n") i += 1;
      row.push(cell);
      cell = "";
      if (row.some((value) => value.trim())) rows.push(row);
      row = [];
    } else cell += char;
  }
  row.push(cell);
  if (row.some((value) => value.trim())) rows.push(row);
  return rows;
}

/** Marks people the referral search found. They are not people you know. */
export const STRANGER = "Found for a referral";

const toContact = (row: Row): Contact => ({
  id: String(row.id),
  name: String(row.name),
  company: String(row.company),
  role: String(row.role),
  relation: String(row.relation),
  url: row.url as string | null,
  source: String(row.source),
  lastContactAt: row.last_contact_at as string | null,
  followUpOn: row.follow_up_on as string | null,
});

export function addContact(input: {
  name: string;
  company: string;
  role?: string;
  relation?: string;
  url?: string | null;
  source?: string;
}): boolean {
  const old = get(
    "SELECT id FROM agent_contacts WHERE tenant_id=? AND name=? AND company=?",
    tenant(),
    input.name,
    input.company,
  );
  if (old) return false;
  insert("agent_contacts", {
    id: newId(),
    tenant_id: tenant(),
    name: input.name,
    company: input.company,
    company_key: normalizeName(input.company),
    role: input.role ?? "",
    relation: input.relation ?? "",
    url: input.url ?? null,
    source: input.source ?? "Added by you",
  });
  return true;
}

/** LinkedIn's own export. Email addresses in the file are not stored. */
export function importConnections(text: string): {
  added: number;
  rows: number;
} {
  const rows = parseCsv(text.replace(/^\uFEFF/, ""));
  const head = rows.findIndex((row) =>
    row.some((cell) => /^first name$/i.test(cell.trim())),
  );
  if (head < 0) throw new Error("This is not a LinkedIn Connections.csv file");
  const names = rows[head].map((cell) => cell.trim().toLowerCase());
  const cell = (row: string[], name: string) =>
    row[names.indexOf(name)]?.trim() ?? "";
  let added = 0;
  const people = rows.slice(head + 1);
  for (const row of people) {
    const name = `${cell(row, "first name")} ${cell(row, "last name")}`.trim();
    if (!name || !cell(row, "company")) continue;
    if (
      addContact({
        name,
        company: cell(row, "company"),
        role: cell(row, "position"),
        relation: "LinkedIn connection",
        url: cell(row, "url") || null,
        source: "LinkedIn export",
      })
    )
      added += 1;
  }
  return { added, rows: people.length };
}

export function listContacts(employer?: string): Contact[] {
  const rows = employer
    ? all(
        "SELECT * FROM agent_contacts WHERE tenant_id=? AND company_key=? ORDER BY name",
        tenant(),
        normalizeName(employer),
      )
    : all(
        "SELECT * FROM agent_contacts WHERE tenant_id=? ORDER BY follow_up_on IS NULL, follow_up_on, company, name LIMIT 500",
        tenant(),
      );
  return rows.map(toContact);
}

/** People there whom you really know. */
export const listKnown = (employer: string) =>
  listContacts(employer).filter((item) => item.relation !== STRANGER);

/** One follow-up is suggested after a first message, then none. */
export function markMessaged(id: string): void {
  const row = get(
    "SELECT * FROM agent_contacts WHERE id=? AND tenant_id=?",
    id,
    tenant(),
  );
  if (!row) return;
  const first = !row.last_contact_at;
  patch("agent_contacts", id, {
    last_contact_at: nowIso(),
    follow_up_on: first
      ? new Date(Date.now() + 6 * 86_400_000).toISOString().slice(0, 10)
      : null,
  });
  logEvent("message", id);
}

export function deleteContact(id: string): void {
  run("DELETE FROM agent_contacts WHERE id=? AND tenant_id=?", id, tenant());
}
