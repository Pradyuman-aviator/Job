/** Everything needed for one application, built without a model. */

import * as jobsRepo from "@server/repositories/jobs";
import type {
  EvaluatedOpening,
  FormQuestion,
  Opening,
  Packet,
  ProofItem,
} from "@shared/agent-types";
import { buildSheet, listAnswers } from "./answers";
import { checkClaims } from "./claims";
import { evaluateOne } from "./evaluate";
import { feedFor } from "./feeds";
import { listMatches, matchQuestions } from "./matching";
import { listKnown } from "./people";
import { listedSkills, listProof } from "./proof";
import { getOpening, getSource } from "./scan";
import { patch } from "./store";

const USUAL: FormQuestion[] = [
  "First name",
  "Last name",
  "Email",
  "Phone",
  "LinkedIn profile",
  "GitHub link",
  "When do you graduate?",
  "Earliest start date",
].map((label) => ({ label, required: true, type: "input_text" }));

async function readQuestions(
  opening: Opening,
): Promise<{ questions: FormQuestion[]; source: string }> {
  if (opening.questions?.length)
    return {
      questions: opening.questions,
      source: "Read from the employer's form",
    };
  const source = opening.sourceId ? getSource(opening.sourceId) : null;
  if (source?.kind === "greenhouse" && opening.requisitionId) {
    try {
      const detail = await feedFor("greenhouse").detail?.(
        source.token,
        opening.requisitionId,
      );
      if (detail?.questions?.length) {
        patch("agent_openings", opening.id, {
          questions: JSON.stringify(detail.questions),
        });
        return {
          questions: detail.questions,
          source: "Read from the employer's form",
        };
      }
    } catch {
      // The usual questions below still help when the board is offline.
    }
  }
  return {
    questions: USUAL,
    source:
      "Usual questions. This employer's form could not be read in advance",
  };
}

const plainGroup = (group: string) => group.split("|")[0].trim();
const lower = (text: string) =>
  /^[A-Z][a-z]/.test(text) ? text[0].toLowerCase() + text.slice(1) : text;
/** First full thought of a proof item, short enough for a message. */
function shortClaim(text: string): string {
  const first = text.split(/;\s|\.\s|:\s(?=[A-Z/])/)[0].replace(/[.;:]$/, "");
  return first.length <= 190
    ? first
    : `${first.slice(0, first.lastIndexOf(",", 190) > 60 ? first.lastIndexOf(",", 190) : first.lastIndexOf(" ", 190))}`;
}
const VERB =
  /^(built|fixed|added|authored|created|designed|wrote|led|made|shipped|replaced|broke|generated|deployed|developed|implemented|hardened|improved)\b/i;

export const claimLines = (lead: ProofItem[]): string[] =>
  lead
    .filter((item) => VERB.test(item.text))
    .slice(0, 2)
    .map((item) => {
      const where = plainGroup(item.group);
      const claim = lower(shortClaim(item.text));
      return `For ${where}, I ${claim}.`;
    });

export function draftIntro(
  opening: Opening,
  lead: ProofItem[],
  to: string | null,
): string {
  return [
    `Hi${to ? ` ${to.split(" ")[0]}` : ""},`,
    `I am applying for ${opening.title} at ${opening.employer}${opening.requisitionId && opening.sourceId ? ` (job ${opening.requisitionId.slice(0, 12)})` : ""}.`,
    ...claimLines(lead),
    to
      ? "Is this role still open for someone at my stage? I would value any advice before I apply."
      : "I can share the code and walk through how it works.",
  ].join("\n\n");
}

/** How well a proof item answers this job. */
function ranker(result: EvaluatedOpening) {
  const need = new Set(result.fit.skills.map((item) => item.skill));
  return (item: ProofItem) =>
    item.skills.filter((skill) => need.has(skill)).length * 2 +
    item.domains.filter((domain) => result.fit.domains.includes(domain))
      .length *
      3 +
    (item.sourceUrl && item.linkStatus !== "broken" ? 1 : 0);
}

/** Your strongest confirmed proof for one job. */
export function leadProof(id: string): ProofItem[] {
  const result = evaluateOne(id);
  if (!result) return [];
  const rank = ranker(result);
  return listProof()
    .filter((item) => item.status === "confirmed")
    .map((item) => ({ item, score: rank(item) }))
    .filter(({ score }) => score >= 2)
    .sort((a, b) => b.score - a.score)
    .slice(0, 4)
    .map(({ item }) => item);
}

/** Words that name the job. A number in them is not a claim about you. */
export const jobWords = (opening: Opening): string[] =>
  [
    opening.url,
    opening.title,
    opening.employer,
    opening.requisitionId?.slice(0, 12) ?? "",
  ].filter(Boolean);

export async function buildPacket(id: string): Promise<Packet | null> {
  const opening = getOpening(id);
  const result = evaluateOne(id);
  if (!opening || !result) return null;
  const proof = listProof();
  const confirmed = proof.filter((item) => item.status === "confirmed");
  const byId = new Map(confirmed.map((item) => [item.id, item]));
  const need = new Set(result.fit.skills.map((item) => item.skill));
  const rank = (item: ProofItem) =>
    item.skills.filter((skill) => need.has(skill)).length * 2 +
    item.domains.filter((domain) => result.fit.domains.includes(domain))
      .length *
      3 +
    (item.sourceUrl && item.linkStatus !== "broken" ? 1 : 0);
  const lead = confirmed
    .map((item) => ({ item, score: rank(item) }))
    .filter(({ score }) => score >= 2)
    .sort((a, b) => b.score - a.score)
    .slice(0, 4)
    .map(({ item }) => item);

  const { questions, source } = await readQuestions(opening);
  // Seconds the first time, remembered after. Without Qwen the row stays yours.
  await matchQuestions(questions.map((item) => item.label)).catch(
    () => undefined,
  );
  const contact = listContacts(opening.employer)[0] ?? null;
  const text = draftIntro(opening, lead, contact?.name ?? null);
  const evidence = result.fit.skills
    .map((item) => ({
      need: item.skill,
      required: item.required,
      proof:
        item.proofIds
          .map((proofId) => byId.get(proofId))
          .filter((found): found is ProofItem => Boolean(found))
          .sort((a, b) => rank(b) - rank(a))[0] ?? null,
    }))
    .sort((a, b) => Number(b.required) - Number(a.required));

  const resumeEdits: Packet["resumeEdits"] = [];
  const groups = [...new Set(lead.map((item) => item.group))];
  if (groups[0])
    resumeEdits.push({
      change: `Put ${plainGroup(groups[0])} first`,
      because: `It covers ${lead[0].skills.filter((skill) => need.has(skill)).join(", ") || lead[0].domains.join(", ")}, which this posting asks for.`,
    });
  const listed = listedSkills();
  const unlisted = evidence.filter(
    (item) => item.proof && !listed.includes(item.need),
  );
  if (unlisted.length > 0)
    resumeEdits.push({
      change: `Add ${unlisted.map((item) => item.need).join(", ")} to your skills line`,
      because:
        "You have confirmed proof, but the skills line does not name it.",
    });
  const absent = evidence.filter(
    (item) => !item.proof && !listed.includes(item.need) && item.required,
  );
  if (absent.length > 0)
    resumeEdits.push({
      change: `Leave out ${absent.map((item) => item.need).join(", ")}`,
      because:
        "The posting asks for it, but you have no proof. Expect the question in an interview.",
    });
  for (const item of lead)
    if (item.linkStatus === "broken")
      resumeEdits.push({
        change: `Remove the link beside “${shortClaim(item.text).slice(0, 60)}”`,
        because: "The page no longer opens for other people.",
      });

  return {
    openingId: id,
    evidence,
    resumeEdits,
    leadProof: lead,
    sheet: buildSheet(
      questions,
      opening.employer,
      opening.location,
      listAnswers(),
      listMatches(),
    ),
    sheetSource: source,
    intro: {
      text,
      findings: checkClaims(
        text,
        proof,
        listed,
        [
          opening.title,
          opening.employer,
          opening.requisitionId?.slice(0, 12) ?? "",
        ].filter(Boolean),
      ),
      to: contact?.name ?? null,
    },
    interview: interviewQuestions(evidence, lead),
  };
}

function interviewQuestions(
  evidence: Packet["evidence"],
  lead: ProofItem[],
): string[] {
  const out = lead
    .slice(0, 3)
    .map(
      (item) =>
        `${plainGroup(item.group)}: “${shortClaim(item.text)}”. What was broken before, what did you try first, and how do you know it worked?`,
    );
  for (const item of evidence
    .filter((entry) => entry.required && entry.proof)
    .slice(0, 3))
    out.push(
      `Where have you used ${item.need}, and what would you do differently now?`,
    );
  for (const item of evidence
    .filter((entry) => entry.required && !entry.proof)
    .slice(0, 2))
    out.push(
      `You have not shown ${item.need} yet. How would you learn enough in your first two weeks?`,
    );
  return out;
}

/** Hands the job to JobOps for resume tailoring, PDF export and tracking. */
export async function sendToJobOps(id: string): Promise<string> {
  const opening = getOpening(id);
  if (!opening) throw new Error("Opening not found");
  const job = await jobsRepo.createJob({
    source: "manual",
    title: opening.title,
    employer: opening.employer,
    jobUrl: opening.url,
    applicationLink: opening.applyUrl,
    location: opening.location,
    jobDescription: opening.description,
    ...(opening.deadlineAt ? { deadline: opening.deadlineAt } : {}),
    ...(opening.postedAt ? { datePosted: opening.postedAt } : {}),
    ...(opening.requisitionId ? { sourceJobId: opening.requisitionId } : {}),
  });
  return job.id;
}
