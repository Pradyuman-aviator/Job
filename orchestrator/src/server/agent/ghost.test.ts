// @vitest-environment node
import { describe, expect, it } from "vitest";
import { ghostSign } from "./ghost";

const NOW = Date.parse("2026-12-31T00:00:00Z");
const ago = (days: number) => new Date(NOW - days * 86_400_000).toISOString();
const sign = (part: Partial<Parameters<typeof ghostSign>[0]>) =>
  ghostSign(
    {
      state: "open",
      postedAt: ago(5),
      firstSeenAt: ago(5),
      repostOf: null,
      changeNote: null,
      ...part,
    },
    NOW,
  );

describe("ghostSign", () => {
  it("says nothing about a fresh job", () => {
    expect(sign({})).toBeNull();
    expect(sign({ postedAt: ago(90) })).toBeNull();
    expect(sign({ changeNote: "Description edited" })).toBeNull();
  });

  it("warns about an old posting and says how old", () => {
    expect(sign({ postedAt: ago(214) })).toBe(
      "Posted 214 days ago and still listed.",
    );
    expect(sign({ postedAt: null, firstSeenAt: ago(120) })).toBe(
      "First seen here 120 days ago and still listed.",
    );
  });

  it("warns about a job that keeps coming back", () => {
    expect(sign({ repostOf: "old-id" })).toBe(
      "The same job closed and was posted again.",
    );
    expect(
      sign({ postedAt: ago(100), changeNote: "Opened again after closing" }),
    ).toBe(
      "Posted 100 days ago and still listed, and it closed and then opened again.",
    );
  });

  it("does not warn about a job that is already closed", () => {
    expect(sign({ state: "closed", postedAt: ago(400) })).toBeNull();
  });
});
