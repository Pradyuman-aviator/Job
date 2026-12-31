// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { answerQuestion, checkAnswer } from "./ask";
import {
  type Chat,
  linkWasSeen,
  readerName,
  runQwen,
  type Toolbox,
  wasSeen,
} from "./qwen";

const PAGE =
  '{"jobs":[{"title":"Backend Intern","employer":"Acme","location":"Pune, India","url":"https://jobs.example.com/acme/1"}]}';
const box = (reply = PAGE): Toolbox & { call: ReturnType<typeof vi.fn> } => ({
  tools: [{ name: "find_jobs", inputSchema: { type: "object" } }],
  call: vi.fn(async () => ({ ok: true, text: reply })),
  close: async () => undefined,
});
const callTool = (name: string, input: object) => ({
  role: "assistant" as const,
  content: "",
  tool_calls: [{ function: { name, arguments: { ...input } } }],
});
const say = (content: string) => ({ role: "assistant" as const, content });
/** Plays back fixed replies and records what the model was sent. */
function script(...replies: Array<Awaited<ReturnType<Chat>>>) {
  const sent: Array<Record<string, unknown>> = [];
  const ask: Chat = async (body) => {
    sent.push(structuredClone(body));
    return replies[Math.min(sent.length, replies.length) - 1];
  };
  return { ask, sent };
}
const job = {
  title: "Backend Intern",
  employer: "Acme",
  location: "Pune, India",
  url: "https://jobs.example.com/acme/1",
};
const final = (extra: object = {}) =>
  say(JSON.stringify({ answer: "One.", jobs: [job], links: [], ...extra }));

describe("Qwen and the web crawler", () => {
  it("does not open the web when the model does not ask for it", async () => {
    const toolbox = box();
    const { ask } = script(say("Hello"), final({ jobs: [] }));
    const result = await answerQuestion("Hi", toolbox, undefined, ask);
    expect(toolbox.call).not.toHaveBeenCalled();
    expect(result.steps).toEqual([]);
  });

  it("runs the tool the model picks and keeps what the page shows", async () => {
    const toolbox = box();
    const { ask, sent } = script(
      callTool("find_jobs", { url: "https://acme.example.com" }),
      say("Done"),
      final(),
    );
    const result = await answerQuestion("Acme jobs", toolbox, undefined, ask);
    expect(toolbox.call).toHaveBeenCalledWith("find_jobs", {
      url: "https://acme.example.com",
    });
    expect(result.answer.jobs).toEqual([job]);
    expect(JSON.stringify(sent[1].messages)).toContain('"role":"tool"');
  });

  it("drops invented jobs, links and employers", () => {
    const checked = checkAnswer(
      {
        answer: "",
        jobs: [
          { ...job, employer: "Google" },
          { ...job, title: "Chief Engineer" },
          { ...job, url: "https://jobs.example.com/acme/12" },
        ],
        links: ["https://made-up.example.com/x"],
      },
      PAGE,
    );
    expect(checked.jobs).toEqual([{ ...job, employer: "" }]);
    expect(checked.links).toEqual([]);
    expect(checked.dropped).toBe(3);
  });

  it("takes invented links out of the written reply", () => {
    const { answer } = checkAnswer(
      {
        answer: `Real: ${job.url}. Guessed: https://jobs.example.com/acme/backend-intern.`,
        jobs: [],
        links: [],
      },
      PAGE,
    );
    expect(answer).toContain(`Real: ${job.url}.`);
    expect(answer).not.toContain("backend-intern");
  });

  it("stops a model that keeps calling tools", async () => {
    const toolbox = box();
    let count = 0;
    const ask: Chat = async (body) => {
      if (body.format) return final();
      count += 1;
      return callTool("find_jobs", { page: count });
    };
    const { steps } = await runQwen({
      task: "x",
      schema: {},
      toolbox,
      ask,
    });
    expect(steps).toHaveLength(6);
  });

  it("does not repeat an identical call", async () => {
    const toolbox = box();
    const again = callTool("find_jobs", { url: "a" });
    const { ask } = script(again, again, say("Done"), final());
    await runQwen({ task: "x", schema: {}, toolbox, ask });
    expect(toolbox.call).toHaveBeenCalledTimes(1);
  });

  it("carries on when a tool fails, and reports it", async () => {
    const toolbox = box();
    toolbox.call.mockRejectedValueOnce(new Error("Timed out"));
    const { ask, sent } = script(
      callTool("find_jobs", { url: "a" }),
      say("Could not read it"),
      final(),
    );
    const result = await answerQuestion("x", toolbox, undefined, ask);
    expect(result.steps[0].ok).toBe(false);
    expect(result.answer.jobs).toEqual([]);
    expect(JSON.stringify(sent[1].messages)).toContain("Timed out");
  });

  it("matches words and links whole", () => {
    expect(wasSeen(PAGE, "backend  intern")).toBe(true);
    expect(wasSeen(PAGE, "Back")).toBe(false);
    expect(linkWasSeen(PAGE, "https://jobs.example.com/acme")).toBe(false);
    expect(linkWasSeen(PAGE, job.url)).toBe(true);
  });
});

describe("the model that reads postings", () => {
  it("is the trained one when installed, and Qwen otherwise", async () => {
    vi.stubEnv("AGENT_MODEL", "");
    vi.stubEnv("AGENT_READING_MODEL", "");
    const names = ["qwen3.5:4b", "jobpilot-4b:latest"];
    expect(await readerName(async () => names)).toBe("jobpilot-4b");
    expect(await readerName(async () => ["qwen3.5:4b"])).toBe("qwen3.5:4b");
    const down = async () => Promise.reject(new Error("Ollama is closed"));
    expect(await readerName(down)).toBe("qwen3.5:4b");
    vi.stubEnv("AGENT_MODEL", "mine");
    expect(await readerName(async () => names)).toBe("mine");
    vi.unstubAllEnvs();
  });
});
