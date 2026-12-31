import { describe, expect, it } from "vitest";
import { pageLines, readResumeFile } from "./resume-file";

const at = (str: string, x: number, y: number, width = str.length * 5) => ({
  str,
  x,
  y,
  width,
  height: 10,
});
