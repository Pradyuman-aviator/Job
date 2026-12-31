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

const firstLink = (tex: string) =>
  tex.match(/\\href\{([^}]+)\}/)?.[1]?.replace(/\\/g, "") ?? null;

export function texToText(tex: string): string {
  let text = tex.replace(/(?<!\\)%.*$/gm, "");
  // Link labels such as [PRs] are navigation, not part of the claim.
  text = text.replace(/\\href\{[^}]*\}\{\[[^\]]*\]\}/g, "");
  for (let pass = 0; pass < 4; pass += 1)
    text = text
      .replace(/\\href\{[^}]*\}\{([^{}]*)\}/g, "$1")
      .replace(
        /\\(?:textbf|textit|emph|texttt|underline|small|scshape)\{([^{}]*)\}/g,
        "$1",
      );
  return text
    .replace(/\$\|\$/g, " | ")
    .replace(/\\sim/g, "~")
    .replace(/\\times/g, "x")
    .replace(/\\([%&#_$])/g, "$1")
    .replace(/\\[a-zA-Z]+\*?(?:\[[^\]]*\])?/g, " ")
    .replace(/\\\\(?:\[[^\]]*\])?/g, " ")
    .replace(/``|''/g, '"')
    .replace(/ ?--- ?/g, ", ")
    .replace(/(\S)--(\S)/g, "$1–$2")
    .replace(/ -- /g, " to ")
    .replace(/[{}$]/g, "")
    .replace(/\s+/g, " ")
    .replace(/\s+([.,;:)])/g, "$1")
    .trim();
}

function parseTex(tex: string): ParsedResume {
  const body = tex.split("\\begin{document}").at(-1) ?? tex;
  const items: ParsedProof[] = [];
  const listed = new Set<string>();
  let section = "";
  let group = "";
  let groupUrl: string | null = null;
  const command =
    /\\(section|resumeSubheading|resumeProjectHeading|resumeItem|item)(?![a-zA-Z])/g;
  for (const match of body.matchAll(command)) {
    const at = match.index + match[0].length;
    const args: string[] = [];
    let next = at;
    for (let i = 0; i < 4; i += 1) {
      const arg = readBraces(body, next);
      if (!arg) break;
      args.push(arg[0]);
      next = arg[1];
    }
    if (args.length === 0) continue;
    if (match[1] === "section") {
      section = texToText(args[0]);
      group = section;
      groupUrl = null;
    } else if (match[1] === "resumeSubheading") {
      const stack = texToText(args[2] ?? "")
        .split("|")
        .at(1)
        ?.trim();
      group = [texToText(args[0]), stack].filter(Boolean).join(" | ");
      groupUrl = firstLink(args.join(" "));
      if (/education/i.test(section))
        items.push({
          group: "Education",
          text: args.map(texToText).filter(Boolean).join(", "),
          url: null,
        });
    } else if (match[1] === "resumeProjectHeading") {
      group = texToText(args[0]);
      groupUrl = firstLink(args.join(" "));
    } else if (match[1] === "resumeItem") {
      items.push({
        group,
        text: texToText(args[0]),
        url: firstLink(args[0]) ?? groupUrl,
      });
    } else {
      for (const line of args[0].split(/\\\\(?:\[[^\]]*\])?/)) {
        const text = texToText(line);
        if (!text) continue;
        if (/skill/i.test(section))
          for (const skill of skillsIn(text)) listed.add(skill);
        else items.push({ group: section, text, url: firstLink(line) });
      }
    }
  }
  return { items, listed: [...listed] };
}

const HEADINGS =
  /^((?:work |professional |industry |research )?experience|(?:work|employment) history|internships?|(?:key |personal |academic |selected )?projects?|education|(?:technical |core |key )?skills.*|achievements.*|honou?rs.*|leadership.*|open[- ]source.*|awards.*|certifi\w+.*|publications?|positions? of responsibility|extra[- ]?curricular.*|volunteer\w*.*|(?:relevant )?coursework|summary|objective|profile|about me)\s*:?$/i;
const IDLE = /^(summary|objective|profile|about me|(relevant )?coursework)$/i;

function parseText(text: string): ParsedResume {
  const items: ParsedProof[] = [];
  const listed = new Set<string>();
  let section = "Resume";
  let group = "";
  let groupUrl: string | null = null;
  // Two plain lines in a row are one heading: the place, then the role.
  let naming = false;
  for (const raw of text.split(/\r?\n/)) {
    let line = raw.replace(/^#+\s*/, "").trim();
    // The PDF reader keeps a link as <url> at the end of its line.
    const link = line.match(/\s*<(https?:\/\/[^<>\s]+)>$/);
    if (link)
      line = line
        .slice(0, link.index)
        .replace(/\s*\[[^\]]{1,24}\]/g, "")
        .trim();
    if (!line) continue;
    if (line.length < 60 && HEADINGS.test(line)) {
      section = line.replace(/:$/, "");
      group = section;
      groupUrl = null;
      naming = false;
      continue;
    }
    if (/skill/i.test(section)) {
      for (const skill of skillsIn(line)) listed.add(skill);
      continue;
    }
    const bullet = line.match(/^[-•*–▪◦]\s*(.+)$/);
    const previous = items.at(-1);
    if (bullet) {
      items.push({
        group: group || section,
        text: bullet[1].trim(),
        url: link?.[1] ?? bullet[1].match(/https?:\/\/\S+/)?.[0] ?? groupUrl,
      });
      naming = false;
    } else if (/^education$/i.test(section))
      items.push({ group: "Education", text: line, url: null });
    else if (
      previous &&
      !naming &&
      previous.group === group &&
      /^[a-z(]/.test(line)
    )
      previous.text += ` ${line}`;
    else if (section !== "Resume" && !IDLE.test(section)) {
      group = naming ? `${group} | ${line}` : line;
      groupUrl = link?.[1] ?? (naming ? groupUrl : null);
      naming = !naming;
    }
  }
  return { items, listed: [...listed] };
}

export function parseResume(text: string): ParsedResume {
  return /\\(section|resumeItem|begin\{document\})/.test(text)
    ? parseTex(text)
    : parseText(text);
}

const toItem = (row: Row): ProofItem => ({
  id: String(row.id),
  group: String(row.grp),
  text: String(row.text),
  sourceUrl: row.source_url as string | null,
  linkStatus: row.link_status as LinkStatus,
  linkCheckedAt: row.link_checked_at as string | null,
  status: row.status as ProofStatus,
  skills: JSON.parse(String(row.skills)) as string[],
  domains: JSON.parse(String(row.domains)) as string[],
  origin: String(row.origin),
});

export function listProof(): ProofItem[] {
  return all(
    "SELECT * FROM agent_proof WHERE tenant_id=? ORDER BY position",
    tenant(),
  ).map(toItem);
}
export const listedSkills = () => readKv<string[]>("listed_skills", []);

export function importResume(text: string, origin: string) {
  const parsed = parseResume(text);
  let added = 0;
  let position = Number(
    get("SELECT MAX(position) n FROM agent_proof WHERE tenant_id=?", tenant())
      ?.n ?? 0,
  );
  for (const item of parsed.items) {
    if (item.text.length < 12) continue;
    const known = get(
      "SELECT id FROM agent_proof WHERE tenant_id=? AND grp=? AND text=?",
      tenant(),
      item.group,
      item.text,
    );
    if (known) continue;
    position += 1;
    saveNew(item, origin, position);
    added += 1;
  }
  if (parsed.listed.length > 0) writeKv("listed_skills", parsed.listed);
  return { added, listed: parsed.listed.length };
}

function saveNew(item: ParsedProof, origin: string, position: number): string {
  const id = newId();
  const all = `${item.group}\n${item.text}`;
  insert("agent_proof", {
    id,
    tenant_id: tenant(),
    grp: item.group,
    text: item.text,
    source_url: item.url,
    link_status: "unchecked",
    link_checked_at: null,
    status: "unconfirmed",
    skills: JSON.stringify(skillsIn(all)),
    domains: JSON.stringify(domainsIn(all)),
    origin,
    position,
  });
  return id;
}

export function addProof(group: string, text: string, url: string | null) {
  const position =
    Number(
      get("SELECT MAX(position) n FROM agent_proof WHERE tenant_id=?", tenant())
        ?.n ?? 0,
    ) + 1;
  return saveNew({ group, text, url }, "Added by you", position);
}

export function updateProof(
  id: string,
  change: { status?: ProofStatus; text?: string; sourceUrl?: string | null },
): void {
  const row: Row = {};
  if (change.status) row.status = change.status;
  if (change.sourceUrl !== undefined) {
    row.source_url = change.sourceUrl;
    row.link_status = "unchecked";
  }
  if (change.text) {
    const current = get(
      "SELECT grp FROM agent_proof WHERE id=? AND tenant_id=?",
      id,
      tenant(),
    );
    const full = `${current?.grp ?? ""}\n${change.text}`;
    row.text = change.text;
    row.skills = JSON.stringify(skillsIn(full));
    row.domains = JSON.stringify(domainsIn(full));
    // Edited words are a new claim, so they need approval again.
    if (!change.status) row.status = "unconfirmed";
  }
  if (Object.keys(row).length > 0) patch("agent_proof", id, row);
}

export function deleteProof(id: string): void {
  run("DELETE FROM agent_proof WHERE id=? AND tenant_id=?", id, tenant());
}

/** A recruiter who clicks a dead link stops believing the line beside it. */
export async function checkLinks(): Promise<{
  checked: number;
  broken: number;
}> {
  const items = listProof().filter((item) => item.sourceUrl);
  const urls = [...new Set(items.map((item) => item.sourceUrl as string))];
  const states = new Map<string, LinkStatus>();
  await Promise.all(
    urls.map(async (url) => {
      try {
        const response = await publicFetch(url, { timeoutMs: 12_000 });
        // A refusal is not proof that the page is gone.
        states.set(
          url,
          response.status === 404 || response.status === 410
            ? "broken"
            : response.ok
              ? "ok"
              : "unchecked",
        );
      } catch {
        states.set(url, "unchecked");
      }
    }),
  );
  for (const item of items)
    patch("agent_proof", item.id, {
      link_status: states.get(item.sourceUrl as string) ?? "unchecked",
      link_checked_at: nowIso(),
    });
  return {
    checked: urls.length,
    broken: [...states.values()].filter((state) => state === "broken").length,
  };
}
