// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type FreehireJob, freehire, keepSuitable, placeOf } from "./freehire";
import { addSource, getSource, scanSource } from "./scan";
import { all, patch, run } from "./store";

// A temporary database in memory. Never open the real one.
vi.mock("@server/db/index", async () => {
  const { default: Database } = await import("better-sqlite3");
  return { db: { $client: new Database(":memory:") } };
});

const job = (over: Partial<FreehireJob> = {}): FreehireJob => ({
  public_slug: "software-intern-acme-1",
  source: "naukri",
  source_type: "aggregator",
  apply_url: "https://freehire.me/api/v1/go/software-intern-acme-1",
  title: "Software Engineering Intern",
  company: "Acme Pvt Ltd",
  location: "Bengaluru",
  countries: ["in"],
  cities: ["Bengaluru"],
  regions: ["apac"],
  work_mode: "onsite",
  description: "Build web services in Python.",
  posted_at: "2026-12-30T10:00:00Z",
  closed_at: null,
  ...over,
});

describe("Freehire postings", () => {
  it("keeps the public page and the apply link", () => {
    const [kept] = keepSuitable([job()]);
    expect(kept.url).toBe("https://freehire.me/jobs/software-intern-acme-1");
    expect(kept.applyUrl).toContain("/go/");
    expect(kept.location).toBe("Bengaluru, India");
  });

  it("drops closed, senior, experienced, unrelated and unnamed jobs", () => {
    const bad = [
      job({ closed_at: "2026-12-30T10:00:00Z" }),
      job({ title: "Senior Software Engineer" }),
      job({ description: "Minimum 5 years of experience required." }),
      job({ title: "Sales Intern" }),
      job({ company: "" }),
      job({ company: "**********" }),
      job({ source: "telegram" }),
    ].map((item, i) => ({ ...item, public_slug: `bad-${i}` }));
    expect(keepSuitable(bad)).toEqual([]);
  });

  it("keeps one copy of a job, from the employer's own board", () => {
    const kept = keepSuitable([
      job({ public_slug: "a-copy", company: "Acme" }),
      job({ public_slug: "z-own", source: "workday", source_type: "ats" }),
      job({ public_slug: "pune", cities: ["Pune"], location: "Pune" }),
    ]);
    expect(kept.map((raw) => raw.jobId)).toEqual(["z-own", "pune"]);
  });

  it("says a place only when Freehire gave one", () => {
    expect(
      placeOf(job({ location: "", cities: [], work_mode: "remote" })),
    ).toBe("India, Remote");
    expect(
      placeOf(
        job({
          location: "Remote",
          countries: [],
          cities: [],
          regions: ["global"],
          work_mode: "remote",
        }),
      ),
    ).toBe("Remote, Worldwide");
    expect(
      placeOf(
        job({ location: "Jakarta", countries: ["id"], work_mode: "remote" }),
      ),
    ).toBe("Jakarta, Remote");
    expect(placeOf(job({ location: "Waltham", countries: ["in", "us"] }))).toBe(
      "Waltham",
    );
  });
});

describe("a Freehire scan", () => {
  let listed: FreehireJob[] = [];
  /** What the single-job address answers: open, closed, gone or an error. */
  let single: Record<string, FreehireJob | 404 | 500> = {};
  let calls: string[] = [];
  let missing = 0;

  const scan = async () => {
    const id = addSource("freehire", "india-junior", "Freehire", "Freehire");
    const source = getSource(id);
    if (!source) throw new Error("no source");
    await scanSource(source);
  };
  const saved = () =>
    Object.fromEntries(
      all("SELECT requisition_id id, state FROM agent_openings").map((row) => [
        row.id,
        row.state,
      ]),
    );

  beforeEach(() => {
    run("DELETE FROM agent_openings");
    run("DELETE FROM agent_sources");
    listed = [];
    single = {};
    calls = [];
    missing = 0;
    vi.stubGlobal("fetch", async (input: string) => {
      const url = new URL(input);
      calls.push(url.pathname);
      if (url.pathname.endsWith("/search")) {
        const offset = Number(url.searchParams.get("offset"));
        // The real service leaves a few jobs out of some pages.
        const data = listed.slice(offset, offset + 100 - missing);
        return Response.json({ data, meta: { total: listed.length } });
      }
      const found = single[url.pathname.split("/").pop() ?? ""];
      return typeof found === "object"
        ? Response.json({ data: found })
        : new Response("{}", { status: found ?? 404 });
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("reads every page", async () => {
    listed = Array.from({ length: 130 }, (_, i) =>
      job({ public_slug: `job-${i}`, company: `Company ${i}` }),
    );
    expect(await freehire.list("india-junior")).toHaveLength(130);
    expect(calls).toHaveLength(2);
    await expect(freehire.list("nothing")).rejects.toThrow();
  });

  it("goes on after a short page, and fails on an empty one", async () => {
    listed = Array.from({ length: 230 }, (_, i) =>
      job({ public_slug: `job-${i}`, company: `Company ${i}` }),
    );
    missing = 3;
    expect(await freehire.list("india-junior")).toHaveLength(224);
    missing = 100;
    await expect(freehire.list("india-junior")).rejects.toThrow(
      /before the end/,
    );
  });

  it("closes a job only when Freehire says it is closed", async () => {
    listed = ["still", "shut", "gone", "unknown", "listed"].map((name) =>
      job({ public_slug: name, company: name }),
    );
    await scan();
    listed = [listed[4]];
    single = {
      still: job(),
      shut: job({ closed_at: "2026-12-31T00:00:00Z" }),
      gone: 404,
      unknown: 500,
    };
    await scan();
    await scan();
    expect(saved()).toEqual({
      still: "open",
      shut: "closed",
      gone: "closed",
      unknown: "open",
      listed: "open",
    });
  });

  it("does not repeat a job that an employer's own board has", async () => {
    listed = [job()];
    await scan();
    const [row] = all("SELECT * FROM agent_openings");
    patch("agent_openings", String(row.id), {
      source_kind: "lever",
      key: "lever:acme:1",
      source_id: "acme",
    });
    await scan();
    expect(all("SELECT id FROM agent_openings")).toHaveLength(1);
  });

  it("keeps the source's own name", async () => {
    listed = [job()];
    await scan();
    expect(all("SELECT label FROM agent_sources")).toEqual([
      { label: "Freehire" },
    ]);
  });
});
