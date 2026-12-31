// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { answerQuestion, checkAnswer } from "./ask";
import { type Chat, linkWasSeen, runQwen, type Toolbox, wasSeen } from "./qwen";

const PAGE =
  '{"jobs":[{"title":"Backend Intern","employer":"Acme","location":"Pune, India","url":"https://jobs.example.com/acme/1"}]}';
const box = (reply = PAGE): Toolbox & { call: ReturnType<typeof vi.fn> } => ({
  tools: [{ name: "find_jobs", inputSchema: { type: "object" } }],
  call: vi.fn(async () => ({ ok: true, text: reply })),
  close: async () => undefined,
});
