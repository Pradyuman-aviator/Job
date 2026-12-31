// @vitest-environment node
import type { Server } from "node:http";
import type { RawOpening } from "@server/agent/feeds";
import type { EvaluatedOpening, TodayBrief } from "@shared/agent-types";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { startServer, stopServer } from "./test-utils";

const LONG =
  "You will build Python services on Kubernetes with our platform team in Bengaluru. ".repeat(
    6,
  );
const raw = (jobId: string, change: Partial<RawOpening> = {}): RawOpening => ({
  jobId,
  employer: "Juspay",
  title: "Backend Engineer Intern",
  location: "Bengaluru, India",
  url: `https://example.com/jobs?jobId=${jobId}`,
  applyUrl: `https://example.com/apply?jobId=${jobId}`,
  description: LONG,
  postedAt: new Date().toISOString(),
  deadlineAt: null,
  updatedToken: null,
  ...change,
});

describe.sequential("Job Agent", () => {
  let server: Server;
  let baseUrl: string;
  let closeDb: () => void;
  let tempDir: string;
  let scan: typeof import("@server/agent/scan");
  let source: import("@server/agent/scan").SourceRow;

  beforeEach(async () => {
    ({ server, baseUrl, closeDb, tempDir } = await startServer());
    scan = await import("@server/agent/scan");
    source = scan.getSource(
      scan.addSource("lever", "juspay", "Juspay", "seed"),
    ) as typeof source;
    // The first start loads the whole app, which is slow on a cold disk.
  }, 180_000);
  afterEach(async () => {
    await stopServer({ server, closeDb, tempDir });
  });

  async function call<T>(method: string, path: string, body?: unknown) {
    const response = await fetch(`${baseUrl}/api/agent${path}`, {
      method,
      headers: { "content-type": "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const json = (await response.json()) as {
      ok: boolean;
      data: T;
      error?: { message: string };
    };
    return {
      status: response.status,
      data: json.data,
      error: json.error?.message,
    };
  }
  async function confirmProof() {
    await call("POST", "/proof", {
      text: "Shipped Python services to Kubernetes",
      group: "Work",
    });
    const { items } = (
      await call<{ items: Array<{ id: string }> }>("GET", "/proof")
    ).data;
    await call("PATCH", `/proof/${items[0].id}`, { status: "confirmed" });
  }
  const list = async (view = "possible") =>
    (await call<{ items: EvaluatedOpening[] }>("GET", `/openings?view=${view}`))
      .data.items;

  it("closes a job only after two clean scans miss it, and reopens it", async () => {
    await scan.recordScan(source, [
      raw("A-100001"),
      raw("B-100002", { title: "Data Engineer" }),
    ]);
    await scan.recordScan(source, [raw("A-100001")]);
    expect((await list()).map((item) => item.opening.state).sort()).toEqual([
      "open",
      "unconfirmed",
    ]);
    await scan.recordScan(source, [raw("A-100001")]);
    expect(
      (await list("closed")).map((item) => item.opening.requisitionId),
    ).toEqual(["B-100002"]);
    await scan.recordScan(source, [
      raw("A-100001"),
      raw("B-100002", { title: "Data Engineer" }),
    ]);
    const back = (await list()).find(
      (item) => item.opening.requisitionId === "B-100002",
    );
    expect(back?.opening).toMatchObject({
      state: "open",
      changeNote: "Opened again after closing",
    });
  });

  it("never reads a failed or suddenly empty board as closed jobs", async () => {
    const native = globalThis.fetch;
    const reply = (make: () => Response) => {
      globalThis.fetch = ((input: string | URL, init?: RequestInit) =>
        String(input).includes("api.lever.co")
          ? Promise.resolve(make())
          : native(input, init)) as typeof fetch;
    };
    try {
      const jobs = ["1", "2", "3", "4", "5"].map((id) => ({
        id,
        text: `Software Engineer, Team ${id}`,
        categories: { location: "Pune, India" },
        hostedUrl: `https://jobs.lever.co/juspay/${id}`,
        applyUrl: `https://jobs.lever.co/juspay/${id}/apply`,
        descriptionPlain: LONG,
      }));
      reply(() => Response.json(jobs));
      await scan.scanSource(source);
      const again = () => scan.getSource(source.id) as typeof source;
      reply(() => new Response("down", { status: 503 }));
      await expect(scan.scanSource(again())).rejects.toThrow("503");
      await expect(scan.scanSource(again())).rejects.toThrow("503");
      expect(scan.listSources()[0]).toMatchObject({
        health: "failed",
        openings: 5,
      });
      reply(() => Response.json([]));
      await scan.scanSource(again());
      await scan.scanSource(again());
      expect(scan.listSources()[0]).toMatchObject({
        health: "suspicious",
        openings: 5,
      });
      expect(await list()).toHaveLength(5);
    } finally {
      globalThis.fetch = native;
    }
  });

  it("keeps the same title in two cities apart and links them (Juspay)", async () => {
    await scan.recordScan(source, [
      raw("DEV-BE02"),
      raw("DEV-BE04", { location: "Mumbai, India" }),
    ]);
    const items = await list();
    expect(items).toHaveLength(2);
    expect(items[0].siblings).toHaveLength(1);
    const today = (await call<TodayBrief>("GET", "/today")).data;
    expect(today.queue).toHaveLength(1);
    expect(today.queue[0].siblings).toHaveLength(1);
  });

  it("shows at most ten, two per employer, and does not repeat them the next day", async () => {
    const many = Array.from({ length: 30 }, (_, i) =>
      raw(`J-${i}`, {
        employer: `Employer ${i % 15}`,
        title: `Software Engineer Intern ${i}`,
      }),
    );
    await scan.recordScan(source, many);
    // Nothing is confirmed yet, so this is a preview that uses no jobs up.
    const preview = (await call<TodayBrief>("GET", "/today")).data;
    expect(preview.queue).toHaveLength(5);
    expect(preview.queue[0].opening.firstShownOn).toBeNull();
    await confirmProof();
    const first = (await call<TodayBrief>("GET", "/today")).data.queue;
    expect(first).toHaveLength(10);
    const same = (await call<TodayBrief>("GET", "/today")).data.queue;
    expect(same.map((item) => item.opening.id).sort()).toEqual(
      first.map((item) => item.opening.id).sort(),
    );
    await call("POST", `/openings/${first[0].opening.id}/decision`, {
      decision: "skip",
    });
    expect((await call<TodayBrief>("GET", "/today")).data.queue).toHaveLength(
      9,
    );
    const { sql } = await import("@server/agent/store");
    sql().exec(
      "UPDATE agent_openings SET first_shown_on='2026-01-01' WHERE first_shown_on IS NOT NULL",
    );
    const next = (await call<TodayBrief>("GET", "/today")).data.queue;
    const old = new Set(first.map((item) => item.opening.id));
    expect(next.some((item) => old.has(item.opening.id))).toBe(false);
  });

  it("filters by stated pay and counts the jobs that state none", async () => {
    await scan.recordScan(source, [
      raw("P-1", { description: `${LONG} Stipend: ₹40,000 per month.` }),
      raw("P-2", {
        title: "Data Engineer Intern",
        description: `${LONG} Stipend: ₹15,000 per month.`,
      }),
      raw("P-3", { title: "Platform Engineer Intern" }),
    ]);
    const paid = async (query: string) =>
      (
        await call<{ items: EvaluatedOpening[]; unstated: number }>(
          "GET",
          `/openings?${query}`,
        )
      ).data;
    const high = await paid("pay=stipend&min=25000");
    expect(high.items.map((item) => item.pay.stipend?.high)).toEqual([40_000]);
    expect(high.unstated).toBe(1);
    expect((await paid("pay=stipend&min=25000&unstated=1")).items).toHaveLength(
      2,
    );
    // A stipend says nothing about yearly pay.
    expect(await paid("pay=ctc&min=1")).toMatchObject({
      items: [],
      unstated: 3,
    });
    expect((await paid("pay=nonsense&min=x")).items).toHaveLength(3);
  });

  it("never shows a hidden company, except a job being pursued", async () => {
    await scan.recordScan(source, [
      raw("H-1", { employer: "Meta" }),
      raw("H-2", { employer: "Meta", title: "Data Engineer Intern" }),
      raw("H-3", { employer: "Metabase" }),
    ]);
    const kept = (await list()).find(
      (item) => item.opening.title === "Data Engineer Intern",
    ) as EvaluatedOpening;
    const gone = (await list()).find(
      (item) =>
        item.opening.employer === "Meta" && item.opening.id !== kept.opening.id,
    ) as EvaluatedOpening;
    await call("POST", `/openings/${kept.opening.id}/decision`, {
      decision: "pursue",
    });
    // The company form does not matter. A longer name is another company.
    await call("POST", "/hidden", { employer: "META, Inc.", hidden: true });
    const names = async () =>
      (await list()).map((item) => item.opening.employer).sort();
    expect(await names()).toEqual(["Meta", "Metabase"]);
    const today = (await call<TodayBrief>("GET", "/today")).data;
    expect(today.queue.map((item) => item.opening.employer)).toEqual([
      "Metabase",
    ]);
    // A saved link still opens and says why the job is not in the lists.
    const detail = await call<{ hidden: boolean; evaluated: unknown }>(
      "GET",
      `/openings/${gone.opening.id}`,
    );
    expect(detail.data.hidden).toBe(true);
    expect(detail.data.evaluated).not.toBeNull();
    const back = await call<unknown[]>("POST", "/hidden", {
      employer: "meta",
      hidden: false,
    });
    expect(back.data).toEqual([]);
    expect(await names()).toEqual(["Meta", "Meta", "Metabase"]);
    expect(
      (await call("POST", "/hidden", { employer: "--", hidden: true })).status,
    ).toBe(400);
  });

  it("shows which decisions a rule change moves, and undoes it", async () => {
    await scan.recordScan(source, [
      raw("X-1", {
        title: "Software Engineer",
        description: `${LONG} Requires 2+ years of experience.`,
      }),
    ]);
    expect(await list("excluded")).toHaveLength(1);
    const preview = await call<{ added: unknown[] }>("POST", "/rules/preview", {
      maxYears: 2,
    });
    expect(preview.data.added).toHaveLength(1);
    expect(await list()).toHaveLength(0);
    await call("PUT", "/rules", { maxYears: 2 });
    expect(await list()).toHaveLength(1);
    const undo = await call<{ removed: unknown[] }>("PUT", "/rules", {
      maxYears: 1,
    });
    expect(undo.data.removed).toHaveLength(1);
  });

  it("asks a question once and applies the answer to every job", async () => {
    await scan.recordScan(source, [
      raw("Q-1", { description: `${LONG} Open to 2028 graduates.` }),
      raw("Q-2", {
        title: "Platform Engineer Intern",
        description: `${LONG} For the 2027 batch.`,
      }),
    ]);
    const before = await call<{
      pending: Array<{ intent: string; affects: unknown[] }>;
    }>("GET", "/questions");
    expect(
      before.data.pending.find((item) => item.intent === "grad_month")?.affects,
    ).toHaveLength(2);
    expect(
      (await call("PUT", "/answers", { intent: "grad_month", value: "soon" }))
        .status,
    ).toBe(400);
    await call("PUT", "/answers", { intent: "grad_month", value: "2028-05" });
    expect((await list()).map((item) => item.opening.requisitionId)).toEqual([
      "Q-1",
    ]);
    expect(
      (await list("excluded")).map((item) => item.opening.requisitionId),
    ).toEqual(["Q-2"]);
  });

  it("refuses to start again while an application is uncertain", async () => {
    await scan.recordScan(source, [raw("S-1")]);
    const id = (await list())[0].opening.id;
    const send = (body: unknown) =>
      call<{ state: string }>("POST", `/openings/${id}/submission`, body);
    await send({ state: "preparing" });
    expect((await send({ state: "uncertain" })).data.state).toBe("uncertain");
    const again = await send({ state: "preparing" });
    expect(again.status).toBe(400);
    expect(again.error).toContain("Check with the employer");
    expect((await call("POST", `/openings/${id}/fill`, {})).status).toBe(400);
    expect(
      (await send({ state: "preparing", checkedNotReceived: true })).data.state,
    ).toBe("preparing");
    await send({ state: "submitted", receipt: "Email of 31 Dec" });
    expect(
      (await send({ state: "preparing", checkedNotReceived: true })).status,
    ).toBe(400);
  });

  it("puts an assessment due in three hours first, with no model set up", async () => {
    await scan.recordScan(source, [
      raw("DEV-BE02"),
      raw("DEV-BE04", { location: "Mumbai, India" }),
    ]);
    for (const item of await list())
      await call("POST", `/openings/${item.opening.id}/decision`, {
        decision: "pursue",
      });
    const mail = {
      subject: "Juspay online assessment",
      body: "Your assessment for Backend Engineer Intern expires in 3 hours.",
      receivedAt: new Date().toISOString(),
    };
    await call("POST", "/inbox", mail);
    const today = (await call<TodayBrief>("GET", "/today")).data;
    expect(today.plan[0].title).toBe("Handle 1 dated email");
    expect(today.urgent[0]).toMatchObject({
      kind: "assessment",
      openingId: null,
    });
    expect(today.urgent[0].candidates).toHaveLength(2);
    const due =
      Date.parse(today.urgent[0].dueAt ?? "") - Date.parse(mail.receivedAt);
    expect(due).toBe(3 * 3_600_000);
  });

  it("builds a packet from confirmed proof only", async () => {
    await scan.recordScan(source, [raw("P-1")]);
    const id = (await list())[0].opening.id;
    await call("POST", "/proof/import", {
      text: "Projects\nKarma tool\n- Built a Python test tool that runs on Kubernetes clusters\nSkills\nPython, Docker",
    });
    const packet = async () =>
      (
        await call<import("@shared/agent-types").Packet>(
          "GET",
          `/openings/${id}/packet`,
        )
      ).data;
    expect((await packet()).leadProof).toHaveLength(0);
    const { items } = (
      await call<{ items: Array<{ id: string; status: string }> }>(
        "GET",
        "/proof",
      )
    ).data;
    expect(items[0].status).toBe("unconfirmed");
    await call("PATCH", `/proof/${items[0].id}`, { status: "confirmed" });
    const ready = await packet();
    expect(ready.leadProof).toHaveLength(1);
    expect(ready.intro?.findings.every((finding) => finding.ok)).toBe(true);
    expect(
      ready.evidence.find((item) => item.need === "Kubernetes")?.proof?.id,
    ).toBe(items[0].id);
  });

  it("imports LinkedIn connections without storing email addresses", async () => {
    await scan.recordScan(source, [raw("C-1")]);
    const csv =
      'Notes:\n"text"\n\nFirst Name,Last Name,URL,Email Address,Company,Position,Connected On\nAsha,Rao,https://linkedin.com/in/a,asha@example.com,Juspay Technologies Pvt Ltd,SDE,01 Jan 2026\n';
    expect(
      (await call<{ added: number }>("POST", "/people/import", { text: csv }))
        .data.added,
    ).toBe(1);
    expect((await list())[0].connections).toBe(1);
    const { sql } = await import("@server/agent/store");
    expect(
      JSON.stringify(sql().prepare("SELECT * FROM agent_contacts").all()),
    ).not.toContain("asha@");
  });
});
