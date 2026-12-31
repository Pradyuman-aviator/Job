import type { SourceKind } from "@shared/agent-types";

export type JobAddress = {
  /** Stable identity: the employer's own requisition when it is known. */
  key: string;
  url: string;
  board: { kind: SourceKind; token: string } | null;
  jobId: string | null;
};

const TRACKING =
  /^(utm_.*|ref|refid|referrer|source|src|gh_src|lever-source.*|lever-origin|fbclid|gclid|trk|trackingid|mc_[ce]id|igshid|_hs.*)$/i;

/** Drops tracking parameters and keeps the ones that name the job. */
export function canonicalUrl(raw: string): string {
  const url = new URL(raw.trim());
  if (url.protocol !== "https:" && url.protocol !== "http:")
    throw new Error("Only web links are supported");
  url.protocol = "https:";
  url.hash = /job|req/i.test(url.hash) ? url.hash : "";
  url.hostname = url.hostname.toLowerCase();
  url.username = "";
  url.password = "";
  for (const name of [...url.searchParams.keys()])
    if (TRACKING.test(name)) url.searchParams.delete(name);
  url.searchParams.sort();
  url.pathname = url.pathname.replace(/\/+$/, "") || "/";
  return url.toString();
}

export function readJobAddress(raw: string): JobAddress {
  const url = new URL(canonicalUrl(raw));
  const host = url.hostname.replace(/^www\./, "");
  const parts = url.pathname.split("/").filter(Boolean);
  const make = (kind: SourceKind, token: string, jobId: string | null) => ({
    key: jobId
      ? `${kind}:${token.toLowerCase()}:${jobId}`
      : `url:${url.toString()}`,
    url: url.toString(),
    board: { kind, token: token.toLowerCase() },
    jobId,
  });

  if (/^(job-boards|boards)(\.eu)?\.greenhouse\.io$/.test(host)) {
    const token = url.searchParams.get("for") ?? parts[0];
    const id =
      url.searchParams.get("token") ??
      (parts[1] === "jobs" ? (parts[2] ?? null) : null);
    if (token && token !== "embed") return make("greenhouse", token, id);
    if (url.searchParams.get("for"))
      return make("greenhouse", url.searchParams.get("for") as string, id);
  }
  if (/^jobs(\.eu)?\.lever\.co$/.test(host) && parts[0])
    return make("lever", parts[0], parts[1] ?? null);
  if (host === "jobs.ashbyhq.com" && parts[0])
    return make("ashby", decodeURIComponent(parts[0]), parts[1] ?? null);
  if (/^(jobs|careers)\.smartrecruiters\.com$/.test(host) && parts[0])
    return make(
      "smartrecruiters",
      parts[0],
      parts[1]?.match(/^\d+/)?.[0] ?? null,
    );
  if (host === "amazon.jobs") {
    const id = url.pathname.match(/\/jobs\/(\d+)/)?.[1];
    if (id)
      return {
        key: `amazon:${id}`,
        url: `https://www.amazon.jobs/en/jobs/${id}`,
        board: null,
        jobId: id,
      };
  }
  const named = ["jobId", "jobid", "job_id", "gh_jid", "reqId", "req", "id"];
  const jobId =
    named.map((name) => url.searchParams.get(name)).find(Boolean) ?? null;
  return {
    key: `url:${url.toString()}`,
    url: url.toString(),
    board: null,
    jobId,
  };
}
