// @vitest-environment node
import type { Opening, ProofItem } from "@shared/agent-types";
import type { ResumeProfile } from "@shared/types";
import { describe, expect, it, vi } from "vitest";
import { composeLetter } from "./letter";
import type { Chat } from "./qwen";

// These tests are pure. Never open the real database.
vi.mock("@server/db/index", () => ({ db: {} }));
vi.mock("@server/services/profile", () => ({ getProfile: vi.fn() }));

const job = (company: string, position: string, summary: string) => ({
  id: company,
  company,
  position,
  summary,
  location: "",
  date: "",
  visible: true,
});
const profile: ResumeProfile = {
  basics: { name: "Asha Rao" },
  sections: {
    experience: {
      items: [
        job(
          "Northwind",
          "Software Engineer",
          "<ul><li>Built recommendation systems in Python.</li><li>Wrote billing reports with SQL.</li></ul>",
        ),
        job("Contoso", "Data Intern", "<p>Cleaned survey data with SQL.</p>"),
      ],
    },
  },
};
const opening = {
  title: "Security Intern",
  employer: "Fabrikam",
  description: "We need Python and penetration testing.",
} as Opening;
const says =
  (...sentences: string[]): Chat =>
  async () => ({
    role: "assistant",
    content: JSON.stringify({ sentences }),
  });
const blocked = (text: string) => ({ status: "blocked", text }) as ProofItem;

describe("composeLetter", () => {
  it("keeps true sentences and says what it left out", async () => {
    const letter = await composeLetter(
      opening,
      profile,
      [],
      says(
        "I also built recommendation systems in Python at Northwind.",
        "I led a team of engineers at Northwind.",
        "I have a passion for penetration testing.",
        "At Contoso I cleaned survey data with SQL.",
      ),
    );
    expect(letter.by).toBe("qwen");
    expect(letter.text).toBe(
      [
        "Dear Hiring Team,",
        "I am applying for the Security Intern role at Fabrikam.",
        "I built recommendation systems in Python at Northwind. At Contoso I cleaned survey data with SQL.",
        "Your posting mentions Python. It is on my resume.",
        "Thank you for reading. I would be glad to talk through any of this work.",
        "Sincerely,\nAsha Rao",
      ].join("\n\n"),
    );
    expect(letter.removed).toHaveLength(2);
  });

  it("uses the person's own lines when Qwen is off", async () => {
    const letter = await composeLetter(opening, profile, [], async () => {
      throw new Error("Qwen is not running. Open Ollama, then try again.");
    });
    expect(letter.by).toBe("resume");
    expect(letter.problem).toContain("not running");
    expect(letter.text).toContain(
      "Software Engineer, Northwind:\n- Built recommendation systems in Python.",
    );
  });

  it("uses the person's own lines when almost nothing was true", async () => {
    const letter = await composeLetter(
      opening,
      profile,
      [],
      says("I won an award for penetration testing."),
    );
    expect(letter.by).toBe("resume");
    expect(letter.text).not.toContain("award");
    expect(letter.removed).toHaveLength(1);
  });

  it("never uses a line the person blocked", async () => {
    const letter = await composeLetter(
      opening,
      profile,
      [blocked("Built recommendation systems in Python.")],
      says(
        "I built recommendation systems in Python at Northwind.",
        "I wrote billing reports with SQL at Northwind.",
        "At Contoso I cleaned survey data with SQL.",
      ),
    );
    expect(letter.text).not.toContain("recommendation");
    expect(letter.text).not.toContain("Your posting mentions");
  });

  it("falls back to confirmed proof when Resume studio is empty", async () => {
    const proof = [
      {
        status: "confirmed",
        group: "BillBot | Python",
        text: "Built a billing bot in Python",
      },
      {
        status: "unconfirmed",
        group: "Chess",
        text: "Made a chess engine in Python",
      },
    ] as ProofItem[];
    const { text } = await composeLetter(opening, {}, proof, says());
    expect(text).toContain("BillBot:\n- Built a billing bot in Python");
    expect(text).not.toContain("chess");
    await expect(composeLetter(opening, {}, [], says())).rejects.toThrow(
      "no resume",
    );
  });
});
