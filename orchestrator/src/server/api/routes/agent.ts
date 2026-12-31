import { badRequest, notFound } from "@infra/errors";
import { asyncRoute, ok } from "@infra/http";
import {
  deleteAnswer,
  INTENTS,
  listAnswers,
  saveAnswer,
} from "@server/agent/answers";
import { lastQuestion, startQuestion } from "@server/agent/ask";
import { checkClaims } from "@server/agent/claims";
import { readCoach, saveWeekPlan } from "@server/agent/coach";
import { addLink, discoverEmployers, prettify } from "@server/agent/discover";
import { compareRules, evaluateAll, evaluateOne } from "@server/agent/evaluate";
import { feedFor } from "@server/agent/feeds";
import { checkOpenForm, openAndFill } from "@server/agent/fill";
import {
  employerKey,
  hiddenKeys,
  hideEmployer,
  listHidden,
} from "@server/agent/hidden";
import { readJobAddress } from "@server/agent/identity";
import {
  addEmail,
  listInbox,
  pullFromJobOps,
  updateInbox,
} from "@server/agent/inbox";
import { saveLetter, writeLetter } from "@server/agent/letter";
import { buildPacket, jobWords, sendToJobOps } from "@server/agent/packet";
import { meetsPay } from "@server/agent/pay";
import {
  addContact,
  deleteContact,
  importConnections,
  listContacts,
  listKnown,
  markMessaged,
} from "@server/agent/people";
import {
  getParts,
  qwenWork,
  runQwenWork,
  saveParts,
} from "@server/agent/pipeline";
import {
  addProof,
  checkLinks,
  deleteProof,
  importResume,
  listedSkills,
  listProof,
  updateProof,
} from "@server/agent/proof";
import { modelName, readerName } from "@server/agent/qwen";
import {
  addCompany,
  listReferrals,
  noteReferrerMessaged,
  readReferrers,
  referralWords,
  removeCompany,
  saveCollege,
  startReferrers,
} from "@server/agent/referrers";
import {
  addSource,
  getOpening,
  getSource,
  listSources,
  scanSource,
  scanStatus,
} from "@server/agent/scan";
import { runScan } from "@server/agent/scheduler";
import {
  getRules,
  logEvent,
  nowIso,
  patch,
  writeKv,
} from "@server/agent/store";
import {
  getSubmission,
  listSubmissions,
  setSubmission,
} from "@server/agent/submissions";
import { buildToday, dayInIndia, pendingQuestions } from "@server/agent/today";
import { getJobOpsAppConfig } from "@server/config/app-mode";
import { type Request, Router } from "express";
import { z } from "zod";

export const agentRouter = Router();

// Personal answers and contacts belong on this laptop, not on a shared host.
agentRouter.use((_req, _res, next) =>
  next(getJobOpsAppConfig().appMode === "hosted" ? notFound() : undefined),
);

function parse<T>(
  schema: z.ZodType<T, z.ZodTypeDef, unknown>,
  req: Request,
): T {
  const result = schema.safeParse(req.body ?? {});
  if (!result.success)
    throw badRequest(
      result.error.issues[0]?.message ?? "Check the form",
      result.error.issues,
    );
  return result.data;
}
/** Messages thrown by the agent are written for the user, so show them. */
async function attempt<T>(work: () => T | Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    throw badRequest(
      error instanceof Error ? error.message : "That did not work",
    );
  }
}
const text = (max: number) => z.string().trim().min(1).max(max);
const opening = (id: string) => {
  const found = getOpening(id);
  if (!found) throw notFound("This job is not on this laptop");
  return found;
};
const param = (req: Request, name = "id") => String(req.params[name]);

agentRouter.get(
  "/today",
  asyncRoute(async (_req, res) => ok(res, buildToday())),
);
agentRouter.post(
  "/review-minute",
  asyncRoute(async (_req, res) => {
    logEvent("review_minute", null);
    ok(res, null);
  }),
);

agentRouter.get(
  "/scan",
  asyncRoute(async (_req, res) => ok(res, scanStatus())),
);
agentRouter.post(
  "/scan",
  asyncRoute(async (_req, res) => {
    void runScan(false);
    ok(res, scanStatus(), 202);
  }),
);

agentRouter.get(
  "/qwen",
  asyncRoute(async (_req, res) =>
    ok(res, {
      parts: getParts(),
      work: qwenWork(),
      model: modelName(),
      reader: await readerName(),
    }),
  ),
);
agentRouter.put(
  "/qwen",
  asyncRoute(async (req, res) => {
    const on = z.boolean();
    saveParts(
      parse(z.object({ search: on, read: on, match: on, check: on }), req),
    );
    ok(res, getParts());
  }),
);
agentRouter.post(
  "/qwen/run",
  asyncRoute(async (_req, res) => {
    void runQwenWork();
    ok(res, qwenWork(), 202);
  }),
);
agentRouter.get(
  "/ask",
  asyncRoute(async (_req, res) => ok(res, lastQuestion())),
);
agentRouter.post(
  "/ask",
  asyncRoute(async (req, res) => {
    const { question } = parse(z.object({ question: text(1000) }), req);
    ok(res, await attempt(() => startQuestion(question)), 202);
  }),
);

agentRouter.get(
  "/openings",
  asyncRoute(async (req, res) => {
    const view = String(req.query.view ?? "possible");
    const search = String(req.query.q ?? "")
      .toLowerCase()
      .trim();
    const kind = req.query.pay;
    const least = Math.max(0, Number(req.query.min) || 0);
    let unstated = 0;
    const list = evaluateAll(
      undefined,
      view === "closed" ? "state='closed'" : undefined,
    )
      .filter((item) => {
        if (view === "off") return item.fit.family === "off";
        if (item.fit.family === "off") return false;
        if (view === "excluded") return item.verdict === "excluded";
        if (view === "pursuing") return item.opening.decision === "pursue";
        if (view === "skipped") return item.opening.decision === "skip";
        if (view === "closed") return true;
        return item.verdict !== "excluded" && item.opening.decision !== "skip";
      })
      .filter(
        ({ opening: item }) =>
          !search ||
          `${item.title} ${item.employer} ${item.location}`
            .toLowerCase()
            .includes(search),
      )
      .filter((item) => {
        if (kind !== "stipend" && kind !== "ctc") return true;
        const meets = meetsPay(item.pay, kind, least);
        if (meets === "unstated") unstated += 1;
        return (
          meets === "yes" ||
          (meets === "unstated" && req.query.unstated === "1")
        );
      })
      .sort((a, b) => b.priority - a.priority);
    ok(res, {
      total: list.length,
      items: list.slice(0, 150),
      unstated,
      hidden: listHidden().length,
    });
  }),
);
agentRouter.post(
  "/openings",
  asyncRoute(async (req, res) => {
    const input = parse(
      z.object({
        url: z.string().trim().url("Paste the full job link").max(3000),
        title: z.string().trim().max(300).optional(),
        employer: z.string().trim().max(200).optional(),
        location: z.string().trim().max(300).optional(),
        description: z.string().trim().max(60_000).optional(),
      }),
      req,
    );
    ok(res, await attempt(() => addLink(input)));
  }),
);
agentRouter.get(
  "/openings/:id",
  asyncRoute(async (req, res) => {
    const found = opening(param(req));
    ok(res, {
      evaluated: evaluateOne(found.id),
      hidden: hiddenKeys().has(employerKey(found.employer)),
      description: found.description,
      contacts: listKnown(found.employer),
      submission: getSubmission(found.id),
    });
  }),
);
agentRouter.get(
  "/openings/:id/packet",
  asyncRoute(async (req, res) =>
    ok(res, await buildPacket(opening(param(req)).id)),
  ),
);
agentRouter.get(
  "/referrals",
  asyncRoute(async (_req, res) => ok(res, await listReferrals())),
);
agentRouter.post(
  "/referrals",
  asyncRoute(async (req, res) => {
    const input = parse(
      z.object({
        employer: text(100),
        title: z.string().trim().max(100).default(""),
      }),
      req,
    );
    const id = addCompany(input.employer, input.title);
    await attempt(() => startReferrers(id));
    ok(res, { id }, 202);
  }),
);
// The id is a job's, or that of a company you typed.
agentRouter.get(
  "/referrals/:id",
  asyncRoute(async (req, res) =>
    ok(res, await attempt(() => readReferrers(param(req)))),
  ),
);
agentRouter.post(
  "/referrals/:id",
  asyncRoute(async (req, res) =>
    ok(res, await attempt(() => startReferrers(param(req))), 202),
  ),
);
agentRouter.delete(
  "/referrals/:id",
  asyncRoute(async (req, res) => {
    await attempt(() => removeCompany(param(req)));
    ok(res, null);
  }),
);
agentRouter.post(
  "/referrals/:id/messaged",
  asyncRoute(async (req, res) => {
    const { name } = parse(z.object({ name: text(200) }), req);
    await attempt(() => noteReferrerMessaged(param(req), name));
    ok(res, null);
  }),
);
agentRouter.put(
  "/college",
  asyncRoute(async (req, res) => {
    const { college } = parse(
      z.object({ college: z.string().trim().max(200) }),
      req,
    );
    saveCollege(college);
    ok(res, null);
  }),
);
agentRouter.post(
  "/openings/:id/decision",
  asyncRoute(async (req, res) => {
    const { decision } = parse(
      z.object({ decision: z.enum(["pursue", "later", "skip"]).nullable() }),
      req,
    );
    const { id } = opening(param(req));
    patch("agent_openings", id, {
      decision,
      decided_at: decision ? nowIso() : null,
      later_until:
        decision === "later"
          ? dayInIndia(new Date(Date.now() + 3 * 86_400_000))
          : null,
    });
    if (decision) logEvent("decision", id, decision);
    ok(res, null);
  }),
);
agentRouter.post(
  "/openings/:id/submission",
  asyncRoute(async (req, res) => {
    const input = parse(
      z.object({
        state: z.enum(["preparing", "submitted", "confirmed", "uncertain"]),
        receipt: z.string().trim().max(500).optional(),
        note: z.string().trim().max(1000).optional(),
        checkedNotReceived: z.boolean().optional(),
      }),
      req,
    );
    const { id } = opening(param(req));
    const packet = await buildPacket(id);
    await attempt(() =>
      setSubmission(id, input.state, {
        ...input,
        snapshot: JSON.stringify(packet?.sheet ?? []),
      }),
    );
    ok(res, getSubmission(id));
  }),
);
agentRouter.post(
  "/openings/:id/letter",
  asyncRoute(async (req, res) => {
    const found = opening(param(req));
    ok(res, await attempt(() => writeLetter(found)));
  }),
);
agentRouter.put(
  "/openings/:id/letter",
  asyncRoute(async (req, res) => {
    const input = parse(z.object({ text: text(10_000) }), req);
    const { id } = opening(param(req));
    await attempt(() => saveLetter(id, input.text));
    ok(res, null);
  }),
);
agentRouter.post(
  "/openings/:id/studio",
  asyncRoute(async (req, res) =>
    ok(res, { jobId: await sendToJobOps(opening(param(req)).id) }),
  ),
);
agentRouter.post(
  "/openings/:id/fill",
  asyncRoute(async (req, res) => {
    const found = opening(param(req));
    const sent = getSubmission(found.id);
    if (sent && sent.state !== "preparing")
      throw badRequest(`This application is already marked ${sent.state}.`);
    ok(res, await attempt(() => openAndFill(found, listAnswers())));
  }),
);
agentRouter.post(
  "/openings/:id/check-form",
  asyncRoute(async (req, res) => {
    const found = opening(param(req));
    ok(res, await attempt(() => checkOpenForm(found, listAnswers())));
  }),
);
agentRouter.get(
  "/submissions",
  asyncRoute(async (_req, res) => ok(res, listSubmissions())),
);

agentRouter.get(
  "/questions",
  asyncRoute(async (_req, res) =>
    ok(res, {
      pending: pendingQuestions(evaluateAll()),
      answers: listAnswers(),
      intents: INTENTS,
    }),
  ),
);
const answerKey = {
  intent: text(60),
  context: z.string().trim().max(200).default(""),
};
agentRouter.put(
  "/answers",
  asyncRoute(async (req, res) => {
    const input = parse(z.object({ ...answerKey, value: text(500) }), req);
    await attempt(() => saveAnswer(input.intent, input.context, input.value));
    ok(res, null);
  }),
);
agentRouter.delete(
  "/answers",
  asyncRoute(async (req, res) => {
    const input = parse(z.object(answerKey), req);
    deleteAnswer(input.intent, input.context);
    ok(res, null);
  }),
);

agentRouter.get(
  "/proof",
  asyncRoute(async (_req, res) =>
    ok(res, { items: listProof(), listed: listedSkills() }),
  ),
);
agentRouter.post(
  "/proof/import",
  asyncRoute(async (req, res) => {
    const input = parse(
      z.object({ text: text(200_000), name: z.string().max(200).optional() }),
      req,
    );
    ok(res, importResume(input.text, input.name || "Pasted resume"));
  }),
);
agentRouter.post(
  "/proof/check-links",
  asyncRoute(async (_req, res) => ok(res, await checkLinks())),
);
agentRouter.post(
  "/proof/claims",
  asyncRoute(async (req, res) => {
    const input = parse(
      z.object({
        text: text(10_000),
        openingId: text(100).optional(),
        referralId: text(100).optional(),
      }),
      req,
    );
    const { openingId, referralId } = input;
    const about = openingId
      ? jobWords(opening(openingId))
      : referralId
        ? await attempt(() => referralWords(referralId))
        : [];
    ok(res, checkClaims(input.text, listProof(), listedSkills(), about));
  }),
);
const link = z.string().trim().url("Use a full link").max(2000).nullable();
agentRouter.post(
  "/proof",
  asyncRoute(async (req, res) => {
    const input = parse(
      z.object({ group: text(200), text: text(1000), url: link.default(null) }),
      req,
    );
    ok(res, { id: addProof(input.group, input.text, input.url) }, 201);
  }),
);
agentRouter.patch(
  "/proof/:id",
  asyncRoute(async (req, res) => {
    updateProof(
      param(req),
      parse(
        z.object({
          status: z.enum(["unconfirmed", "confirmed", "blocked"]).optional(),
          text: text(1000).optional(),
          sourceUrl: link.optional(),
        }),
        req,
      ),
    );
    ok(res, null);
  }),
);
agentRouter.delete(
  "/proof/:id",
  asyncRoute(async (req, res) => {
    deleteProof(param(req));
    ok(res, null);
  }),
);

agentRouter.get(
  "/people",
  asyncRoute(async (_req, res) => ok(res, listContacts())),
);
agentRouter.post(
  "/people",
  asyncRoute(async (req, res) => {
    const input = parse(
      z.object({
        name: text(200),
        company: text(200),
        role: z.string().trim().max(200).optional(),
        relation: z.string().trim().max(200).optional(),
        url: link.optional(),
      }),
      req,
    );
    ok(res, { added: addContact(input) }, 201);
  }),
);
agentRouter.post(
  "/people/import",
  asyncRoute(async (req, res) => {
    const input = parse(z.object({ text: text(8_000_000) }), req);
    ok(res, await attempt(() => importConnections(input.text)));
  }),
);
agentRouter.post(
  "/people/:id/messaged",
  asyncRoute(async (req, res) => {
    markMessaged(param(req));
    ok(res, null);
  }),
);
agentRouter.delete(
  "/people/:id",
  asyncRoute(async (req, res) => {
    deleteContact(param(req));
    ok(res, null);
  }),
);

agentRouter.get(
  "/inbox",
  asyncRoute(async (_req, res) => {
    pullFromJobOps();
    ok(res, listInbox());
  }),
);
agentRouter.post(
  "/inbox",
  asyncRoute(async (req, res) => {
    const input = parse(
      z.object({
        subject: text(500),
        body: text(50_000),
        receivedAt: z
          .string()
          .datetime({ offset: true })
          .default(() => nowIso()),
      }),
      req,
    );
    ok(res, { id: addEmail(input) }, 201);
  }),
);
agentRouter.patch(
  "/inbox/:id",
  asyncRoute(async (req, res) => {
    const input = parse(
      z.object({
        openingId: z.string().max(100).optional(),
        done: z.boolean().optional(),
      }),
      req,
    );
    if (input.openingId) opening(input.openingId);
    updateInbox(param(req), input);
    ok(res, null);
  }),
);

agentRouter.get(
  "/sources",
  asyncRoute(async (_req, res) => ok(res, listSources())),
);
agentRouter.post(
  "/sources",
  asyncRoute(async (req, res) => {
    const { url } = parse(
      z.object({
        url: z.string().trim().url("Paste the careers page link").max(2000),
      }),
      req,
    );
    const board = await attempt(() => readJobAddress(url).board);
    if (!board)
      throw badRequest(
        "This careers page is not on Greenhouse, Lever or Ashby. Add single job links instead.",
      );
    const { token } = board;
    // Read it before saving, so a wrong link never becomes a silent source.
    await attempt(() => feedFor(board.kind).list(token));
    const id = addSource(board.kind, token, prettify(token), "you");
    const source = getSource(id);
    const added = source ? await scanSource(source) : 0;
    ok(res, { id, added }, 201);
  }),
);
agentRouter.post(
  "/sources/discover",
  asyncRoute(async (_req, res) => ok(res, await discoverEmployers())),
);
agentRouter.post(
  "/sources/:id/scan",
  asyncRoute(async (req, res) => {
    const source = getSource(param(req));
    if (!source) throw notFound();
    ok(res, { added: await attempt(() => scanSource(source)) });
  }),
);
agentRouter.patch(
  "/sources/:id",
  asyncRoute(async (req, res) => {
    const { state } = parse(
      z.object({ state: z.enum(["watching", "paused"]) }),
      req,
    );
    patch("agent_sources", param(req), { state });
    ok(res, null);
  }),
);

const rulesSchema = z
  .object({
    maxYears: z.number().int().min(0).max(10),
    allowSenior: z.boolean(),
    includeRemoteUnstated: z.boolean(),
    dailyLimit: z.number().int().min(3).max(10),
    coachOn: z.boolean(),
  })
  .partial();
agentRouter.get(
  "/hidden",
  asyncRoute(async (_req, res) => ok(res, listHidden())),
);
agentRouter.post(
  "/hidden",
  asyncRoute(async (req, res) => {
    const input = parse(
      z.object({ employer: text(200), hidden: z.boolean() }),
      req,
    );
    ok(res, await attempt(() => hideEmployer(input.employer, input.hidden)));
  }),
);

agentRouter.get(
  "/rules",
  asyncRoute(async (_req, res) => ok(res, getRules())),
);
agentRouter.post(
  "/rules/preview",
  asyncRoute(async (req, res) =>
    ok(res, compareRules({ ...getRules(), ...parse(rulesSchema, req) })),
  ),
);
agentRouter.put(
  "/rules",
  asyncRoute(async (req, res) => {
    const next = { ...getRules(), ...parse(rulesSchema, req) };
    const change = compareRules(next);
    writeKv("rules", next);
    if (change.added.length + change.removed.length > 0)
      logEvent("correction", null, JSON.stringify(next));
    ok(res, change);
  }),
);

agentRouter.get(
  "/coach",
  asyncRoute(async (_req, res) => ok(res, readCoach())),
);
agentRouter.put(
  "/coach/plan",
  asyncRoute(async (req, res) => {
    const goal = z.number().int().min(0).max(50);
    const input = parse(
      z.object({
        plan: z.object({
          what: text(200),
          when: text(100),
          where: text(100),
          ifThen: text(300),
        }),
        goals: z.object({ applications: goal, messages: goal, practice: goal }),
      }),
      req,
    );
    saveWeekPlan(input.plan, input.goals);
    ok(res, readCoach());
  }),
);
agentRouter.post(
  "/coach/practice",
  asyncRoute(async (_req, res) => {
    logEvent("practice", null);
    ok(res, readCoach());
  }),
);
