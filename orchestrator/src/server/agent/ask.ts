/** Questions for the local model. Its answers are checked before you see them. */
import type { QwenAnswer, QwenJob, QwenRun } from "@shared/agent-types";
import {
  type Chat,
  linkWasSeen,
  openToolbox,
  runQwen,
  type Toolbox,
  wasSeen,
} from "./qwen";

const text = { type: "string" };
const ANSWER = {
  type: "object",
  properties: {
    answer: text,
    jobs: {
      type: "array",
      items: {
        type: "object",
        properties: { title: text, employer: text, location: text, url: text },
        required: ["title", "employer", "location", "url"],
      },
    },
    links: { type: "array", items: text },
  },
  required: ["answer", "jobs", "links"],
};

/** Takes addresses that no tool returned out of the written reply as well. */
const withoutGuessedLinks = (words: string, seen: string) =>
  words.replace(/https?:\/\/[^\s)\]>"'`]+/g, (found) => {
    const link = found.replace(/[.,;:!?*]+$/, "");
    return linkWasSeen(seen, link) ? found : "(link not found on the page)";
  });

/** Drops every job and link that no tool returned, and says how many. */
export function checkAnswer(raw: QwenAnswer, seen: string): QwenAnswer {
  const jobs: QwenJob[] = [];
  for (const job of raw.jobs ?? []) {
    if (!linkWasSeen(seen, job.url) || !wasSeen(seen, job.title)) continue;
    jobs.push({
      ...job,
      employer: wasSeen(seen, job.employer) ? job.employer : "",
      location: wasSeen(seen, job.location) ? job.location : "",
    });
  }
  const links = (raw.links ?? []).filter((link) => linkWasSeen(seen, link));
  const dropped =
    (raw.jobs ?? []).length -
    jobs.length +
    (raw.links ?? []).length -
    links.length;
  return {
    answer: withoutGuessedLinks(String(raw.answer ?? ""), seen),
    jobs,
    links,
    dropped,
  };
}

export async function answerQuestion(
  question: string,
  toolbox: Toolbox | null,
  onStep?: (steps: QwenRun["steps"]) => void,
  ask?: Chat,
): Promise<{ answer: QwenAnswer; steps: QwenRun["steps"] }> {
  const result = await runQwen<QwenAnswer>({
    task: question,
    schema: ANSWER,
    toolbox,
    onStep,
    ask,
  });
  return {
    answer: checkAnswer(result.answer, result.seen),
    steps: result.steps,
  };
}

let current: QwenRun | null = null;
export const lastQuestion = () => current;

/** One question at a time: the graphics card holds one model. */
export function startQuestion(question: string): QwenRun {
  if (current?.state === "working")
    throw new Error("Qwen is still working on the last question.");
  const mine: QwenRun = {
    question,
    state: "working",
    steps: [],
    answer: null,
    error: null,
    web: false,
  };
  current = mine;
  void (async () => {
    let toolbox: Toolbox | null = null;
    try {
      toolbox = await openToolbox();
      mine.web = toolbox !== null;
      const result = await answerQuestion(question, toolbox, (steps) => {
        mine.steps = steps;
      });
      mine.steps = result.steps;
      mine.answer = result.answer;
      mine.state = "done";
    } catch (error) {
      mine.error =
        error instanceof Error ? error.message : "Qwen could not finish.";
      mine.state = "failed";
    } finally {
      await toolbox?.close().catch(() => undefined);
    }
  })();
  return mine;
}
