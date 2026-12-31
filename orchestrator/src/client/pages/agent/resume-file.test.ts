import { describe, expect, it } from "vitest";
import { pageLines, readResumeFile } from "./resume-file";

const at = (str: string, x: number, y: number, width = str.length * 5) => ({
  str,
  x,
  y,
  width,
  height: 10,
});

describe("resume files", () => {
  it("joins wrapped bullets, splits off dates and keeps links", () => {
    expect(
      pageLines(
        [
          at("Portal", 40, 700),
          at("Jun 2026", 500, 700),
          at("•", 50, 685, 4),
          at("Fixed the ﬁlter in", 62, 685),
          at("Kubernetes and more", 62, 673),
          at("•", 50, 660, 4),
          at("Second point", 62, 660),
          at("Projects", 40, 640),
        ],
        [{ url: "https://example.com/pr", rect: [60, 670, 160, 684] }],
      ),
    ).toEqual([
      "Portal, Jun 2026",
      "• Fixed the filter in Kubernetes and more <https://example.com/pr>",
      "• Second point",
      "Projects",
    ]);
  });

  it("does not keep email links", () => {
    expect(
      pageLines(
        [at("Mail", 40, 700)],
        [{ url: "mailto:a@example.com", rect: [40, 695, 80, 715] }],
      ),
    ).toEqual(["Mail"]);
  });

  it("says which files work", async () => {
    await expect(readResumeFile(new File(["x"], "cv.docx"))).rejects.toThrow(
      "Choose a PDF, .tex, .txt or .md file.",
    );
  });
});
