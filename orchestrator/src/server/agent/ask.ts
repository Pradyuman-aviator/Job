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
