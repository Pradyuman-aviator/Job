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

