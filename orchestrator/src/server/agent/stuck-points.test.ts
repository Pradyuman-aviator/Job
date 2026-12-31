// @vitest-environment node
import type { SavedAnswer } from "@shared/agent-types";
import { describe, expect, it, vi } from "vitest";
import { buildSheet, readQuestion } from "./answers";
import { checkEligibility, type Facts, verdictOf } from "./eligibility";
import { agrees, checkForm, type FormField } from "./form-check";
import { isSafeMatch } from "./matching";
import type { Chat } from "./qwen";
import {
  applyReading,
  checkReading,
  isUnclear,
  type RawReading,
} from "./reading";
import { DEFAULT_RULES } from "./store";

vi.mock("@server/db/index", () => ({ db: {} }));

const facts: Facts = {
  gradMonth: "2028-05",
  degree: "B.Tech",
  branch: "Civil Engineering",
  cgpa: 8.1,
  cgpaScale: 10,
  backlogs: 0,
  availableFrom: null,
  fullTime: null,
  cities: ["Bengaluru"],
  relocate: "yes",
  stipendMin: null,
  ctcMin: null,
  noc: null,
  bond: null,
};
const nothing: RawReading = {
  batch_quote: "",
  batch_from: 0,
  batch_to: 0,
  degree_quote: "",
  degree_rule: "not_stated",
  years_quote: "",
  years_minimum: -1,
  place_quote: "",
  india_allowed: "not_stated",
};
const POSTING =
  "We welcome students of every engineering background. You should be finishing college in 2028. Zero experience is fine. This remote role is for people in Canada.";
const post = {
  title: "Backend Intern",
  location: "Remote",
  description: POSTING,
};

describe("postings the rules could not settle", () => {
  it("keeps a point only when its quote is there and supports it", () => {
    const good = checkReading(
      {
        ...nothing,
        degree_quote: "students of every engineering background",
        degree_rule: "any_branch",
        place_quote: "This remote role is for people in Canada",
        india_allowed: "no",
      },
      POSTING,
    );
    expect(good.degree?.anyBranch).toBe(true);
    expect(good.place?.india).toBe(false);
    const invented = checkReading(
      {
        ...nothing,
        batch_quote: "Open to the 2028 batch",
        batch_from: 2028,
        batch_to: 2028,
        years_quote: "Zero experience is fine",
        years_minimum: 3,
        place_quote: "This remote role is for people in Canada",
        india_allowed: "yes",
      },
      POSTING,
    );
    expect(invented).toEqual({
      batch: null,
      degree: null,
      years: null,
      place: null,
    });
  });

  it.each([
    ["Graduating by June 2028", 2028, 2028, { from: null, to: 2028 }],
    ["Graduating in 2027 or later", 2027, 2027, { from: 2027, to: null }],
    ["You graduate in 2027", 2027, 2027, { from: 2027, to: 2027 }],
    ["You are graduating in 2027/28", 2027, 2028, { from: 2027, to: 2028 }],
  ])("reads the years in: %s", (quote, from, to, want) => {
    const read = checkReading(
      { ...nothing, batch_quote: quote, batch_from: from, batch_to: to },
      quote,
    );
    expect(read.batch).toEqual({ quote, ...want });
  });

  it("counts engineering in general as open, but not a computing branch", () => {
    const open = (quote: string) =>
      checkReading(
        { ...nothing, degree_quote: quote, degree_rule: "any_branch" },
        quote,
      ).degree?.anyBranch;
    expect(open("Degree in Computer Science, Engineering or similar")).toBe(
      true,
    );
    expect(open("Degree in Computer Science and Engineering")).toBeUndefined();
    expect(open("Degree in Software Engineering")).toBeUndefined();
  });

  it("does not turn away someone inside an open-ended year range", () => {
    const after = applyReading(
      checkEligibility(post, facts, DEFAULT_RULES),
      {
        batch: { quote: "by June 2028", from: null, to: 2028 },
        degree: null,
        years: null,
        place: null,
      },
      { ...facts, gradMonth: "2027-06" },
      1,
    );
    const batch = after.find((item) => item.key === "gradBatch");
    expect(batch?.state).toBe("satisfied");
    expect(batch?.detail).toContain("2028 or earlier");
  });

  it("settles an open check and never hides a job", () => {
    const checks = checkEligibility(post, facts, DEFAULT_RULES);
    expect(isUnclear(checks)).toBe(true);
    const after = applyReading(
      checks,
      {
        batch: { quote: "finishing college in 2027", from: 2027, to: 2027 },
        degree: { quote: "every engineering background", anyBranch: true },
        years: null,
        place: { quote: "people in Canada", india: false },
      },
      facts,
      1,
    );
    const by = (key: string) => after.find((item) => item.key === key);
    expect(by("degree")?.state).toBe("satisfied");
    expect(by("location")?.state).toBe("conflict");
    expect(by("gradBatch")?.state).toBe("conflict");
    expect(verdictOf(after)).toBe("check");
  });

  it("does not overrule an answer the rules found", () => {
    const strict = checkEligibility(
      { ...post, description: "Only 2026 graduates may apply." },
      facts,
      DEFAULT_RULES,
    );
    const after = applyReading(
      strict,
      {
        batch: { quote: "x", from: 2028, to: 2028 },
        degree: null,
        years: null,
        place: null,
      },
      facts,
      1,
    );
    expect(after.find((item) => item.key === "gradBatch")?.state).toBe(
      "excluded",
    );
  });
});

const saved = (intent: string, value: string): SavedAnswer => ({
  intent,
  context: "",
  value,
  unit: "text",
  approvedAt: "2026-12-31",
  expiresAt: null,
  stale: false,
});

describe("oddly worded form questions", () => {
  it("refuses matches that cannot be right", () => {
    expect(isSafeMatch("Emergency contact phone", "phone")).toBe(false);
    expect(isSafeMatch("Yearly pay you want", "expected_stipend")).toBe(false);
    expect(isSafeMatch("Why do you want this job?", "heard_from")).toBe(false);
    expect(isSafeMatch("Best number to reach you", "phone")).toBe(true);
  });

  it("uses a match, says who made it, and keeps fixed patterns first", () => {
    const label = "Best number to reach you *";
    const matches = { "Best number to reach you": "phone", Email: "phone" };
    expect(readQuestion(label, "", "").intent).toBeNull();
    expect(readQuestion(label, "", "", matches)).toMatchObject({
      intent: "phone",
      guessed: true,
    });
    expect(readQuestion("Email", "", "", matches).intent).toBe("email");
    expect(readQuestion("Gender", "", "", { Gender: "phone" }).personal).toBe(
      true,
    );
    const [row] = buildSheet(
      [{ label, required: true, type: "text" }],
      "Acme",
      "Pune",
      [saved("phone", "9876543210")],
      matches,
    );
    expect(row.note).toContain("Qwen matched this");
  });
});

describe("the filled form", () => {
  const field = (
    label: string,
    value: string,
    required = false,
  ): FormField => ({
    label,
    value,
    required,
    type: "text",
  });
  const job = { title: "Intern", employer: "Acme", location: "Pune" };
  const answers = [
    saved("email", "me@example.com"),
    saved("phone", "9876543210"),
  ];

  it("finds wrong and empty fields without any model", async () => {
    const result = await checkForm(
      [
        field("Email", "me@exmaple.com"),
        field("Phone", "+91 98765 43210"),
        field("City", "", true),
      ],
      answers,
      job,
      {},
      null,
    );
    expect(result.qwen).toBe(false);
    expect(result.issues.map((item) => item.label)).toEqual(["Email", "City"]);
  });

  it("asks Qwen only about fields the rules cannot judge", async () => {
    const asked: string[] = [];
    const ask: Chat = async (body) => {
      asked.push(JSON.stringify(body));
      return {
        role: "assistant",
        content: JSON.stringify({
          field1: "written_for_another_company",
          field2: "contradicts_saved_answer",
          field3: "written_for_another_company",
          field9: "does_not_answer_the_question",
        }),
      };
    };
    const result = await checkForm(
      [
        field("Email", "me@example.com"),
        field("Why us?", "I admire Globex"),
        field("Favourite tool", "dbt"),
        field("A hard bug", "Late data during my internship at Fabrikam"),
      ],
      answers,
      job,
      {},
      ask,
    );
    expect(asked).toHaveLength(1);
    expect(asked[0]).not.toContain("me@example.com");
    // Nothing is saved about the tool, so nothing can contradict it.
    expect(result).toEqual({
      fields: 4,
      qwen: true,
      issues: [
        { label: "Why us?", problem: "Seems written for another company" },
      ],
    });
  });

  it.each([
    ["grad_month", "June 2028", "2028-06", true],
    ["grad_month", "06/2028", "2028-06", true],
    ["grad_month", "2028", "2028-06", true],
    ["grad_month", "May 2028", "2028-06", false],
    ["available_from", "1st June 2027", "2027-06-01", true],
    ["available_from", "05/06/2027", "2027-06-05", true],
    ["available_from", "20 May 2028", "2027-05-20", false],
    ["expected_ctc", "9 LPA", "900000", true],
    ["expected_ctc", "9,00,000", "900000", true],
    ["expected_ctc", "90000", "900000", false],
    ["expected_stipend", "30k", "30000", true],
    ["expected_stipend", "20 to 30k", "30000", null],
    ["backlogs", "None", "0", true],
    ["cgpa", "8.1", "8.1/10", true],
    ["cgpa", "81", "8.1/10", false],
    ["degree", "Bachelor of Technology", "B.Tech", true],
    ["degree", "B.E./B.Tech", "B.Tech", true],
    ["degree", "M.Tech", "B.Tech", false],
    ["degree", "MBA", "B.Tech", null],
    ["branch", "ECE", "Electronics and Communication Engineering", true],
    ["branch", "Computer Science and Engineering", "CSE", true],
    ["branch", "Civil", "Civil Engineering", true],
    ["branch", "Computer Science", "Civil Engineering", false],
    ["branch", "Other", "Civil Engineering", null],
    ["work_auth", "Yes, I am a citizen", "yes", true],
    ["work_auth", "Citizen", "yes", null],
    ["phone", "+91 98765 01234", "9876501234", true],
    ["linkedin", "linkedin.com/in/x", "https://www.linkedin.com/in/x/", true],
  ])("compares %s “%s” with “%s”", (intent, typed, value, expected) =>
    expect(agrees(intent, typed, value)).toBe(expected));

  it("does not take the start of a degree for your availability", () => {
    expect(readQuestion("Start date year", "Acme", "Pune").intent).toBeNull();
    expect(readQuestion("Start date", "Acme", "Pune").intent).toBe(
      "available_from",
    );
  });

  it("still reports the rule checks when Qwen is off", async () => {
    const ask: Chat = async () => {
      throw new Error("not running");
    };
    const result = await checkForm(
      [field("Email", "other@example.com"), field("Why us?", "I like maps")],
      answers,
      job,
      {},
      ask,
    );
    expect(result.qwen).toBe(false);
    expect(result.issues).toHaveLength(1);
  });
});
