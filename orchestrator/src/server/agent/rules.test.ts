// @vitest-environment node
import type { ProofItem } from "@shared/agent-types";
import { describe, expect, it, vi } from "vitest";
import { buildSheet, readQuestion } from "./answers";
import { checkClaims } from "./claims";
import { readDeadline } from "./deadlines";
import { readJobPosting } from "./discover";
import {
  checkEligibility,
  type Facts,
  readBatches,
  readLevel,
  readPay,
  readPlace,
  readYears,
  verdictOf,
} from "./eligibility";
import { readFamily, scoreFit, skillsIn } from "./fit";
import { canonicalUrl, readJobAddress } from "./identity";
import { matchOpenings, readKind } from "./inbox";
import { isPrivateAddress } from "./net";
import { parseCsv } from "./people";
import { parseResume } from "./proof";
import { DEFAULT_RULES } from "./store";
import { cleanEmployer, htmlToText } from "./text";

// These tests are pure. Never open the real database.
vi.mock("@server/db/index", () => ({ db: {} }));

const facts: Facts = {
  gradMonth: "2028-05",
  degree: "B.Tech",
  branch: "Civil Engineering",
  cgpa: 8.1,
  cgpaScale: 10,
  backlogs: 0,
  availableFrom: "2027-05-20",
  fullTime: "yes",
  cities: ["Bengaluru"],
  relocate: "yes",
  stipendMin: 20000,
  ctcMin: null,
  noc: null,
  bond: "no",
};
const post = (
  title: string,
  description: string,
  location = "Bengaluru, India",
) => ({
  title,
  description,
  location,
});
const find = (checks: ReturnType<typeof checkEligibility>, key: string) =>
  checks.find((item) => item.key === key);

describe("job identity", () => {
  it("keeps the parameters that name a job and drops tracking", () => {
    const one = canonicalUrl(
      "https://juspay.io/careers/apply?utm_source=x&jobId=DEV-BE02&ref=li",
    );
    const two = canonicalUrl("https://juspay.io/careers/apply?jobId=DEV-BE04");
    expect(one).toBe("https://juspay.io/careers/apply?jobId=DEV-BE02");
    expect(readJobAddress(one).key).not.toBe(readJobAddress(two).key);
    expect(readJobAddress(one).jobId).toBe("DEV-BE02");
  });
  it("treats two Amazon requisitions as two jobs, and two links to one job as one", () => {
    const a = readJobAddress(
      "https://www.amazon.jobs/en/jobs/10572995/sde-intern?cmpid=1",
    );
    const b = readJobAddress("https://amazon.jobs/jobs/10627794");
    expect(a.key).toBe("amazon:10572995");
    expect(b.key).toBe("amazon:10627794");
    expect(readJobAddress("https://amazon.jobs/en/jobs/10572995").key).toBe(
      a.key,
    );
  });
  it("recognises employer boards", () => {
    expect(
      readJobAddress(
        "https://job-boards.greenhouse.io/cloudsek/jobs/6272361004?gh_src=a",
      ).key,
    ).toBe("greenhouse:cloudsek:6272361004");
    expect(
      readJobAddress(
        "https://boards.greenhouse.io/embed/job_app?for=cloudsek&token=6272361004",
      ).key,
    ).toBe("greenhouse:cloudsek:6272361004");
    expect(() => readJobAddress("javascript:alert(1)")).toThrow();
  });
});

describe("eligibility", () => {
  it("does not read an internship year as a graduation year", () => {
    expect(readBatches("SDE Intern, Summer 2027. Apply now.").years).toEqual(
      [],
    );
    const text =
      "Summer 2027 internship. Candidates must be graduating between December 2027 and September 2029.";
    expect(readBatches(text).years).toEqual([2027, 2028, 2029]);
    const checks = checkEligibility(
      post("SDE Intern 2027", text),
      facts,
      DEFAULT_RULES,
    );
    expect(find(checks, "gradBatch")?.state).toBe("satisfied");
  });
  it("excludes a stated batch that does not match and quotes it", () => {
    const checks = checkEligibility(
      post("SDE Intern", "This role is only for the 2027 batch."),
      facts,
      DEFAULT_RULES,
    );
    expect(find(checks, "gradBatch")).toMatchObject({
      state: "excluded",
      excerpt: expect.stringContaining("2027 batch"),
    });
    expect(verdictOf(checks)).toBe("excluded");
  });
  it("asks for the graduation month instead of guessing it", () => {
    const checks = checkEligibility(
      post("SDE Intern", "Open to 2028 graduates."),
      { ...facts, gradMonth: null },
      DEFAULT_RULES,
    );
    expect(find(checks, "gradBatch")).toMatchObject({
      state: "missing",
      needsAnswer: "grad_month",
    });
  });
  it("flags “related field” for a Civil student without deciding it", () => {
    const checks = checkEligibility(
      post(
        "SDE Intern",
        "Pursuing a degree in Computer Science, Information Technology or a related field.",
      ),
      facts,
      DEFAULT_RULES,
    );
    expect(find(checks, "degree")).toMatchObject({
      state: "conflict",
      resolveBy: "employer",
    });
    expect(verdictOf(checks)).toBe("check");
  });
  it("excludes a strict computer science rule", () => {
    const checks = checkEligibility(
      post("Engineer", "Must have a B.Tech in Computer Science only."),
      facts,
      DEFAULT_RULES,
    );
    expect(find(checks, "degree")?.state).toBe("excluded");
  });
  it("does not read a skill as a degree", () => {
    for (const line of [
      "You must have strong software engineering practices.",
      "1-3 years in security engineering or software engineering is required.",
      "Must know computer science fundamentals.",
    ])
      expect(
        find(
          checkEligibility(post("Engineer", line), facts, DEFAULT_RULES),
          "degree",
        ),
      ).toMatchObject({ state: "missing", needsAnswer: null });
    const both = checkEligibility(
      post(
        "Engineer",
        "Must have strong software engineering practices.\nB.E. or B.Tech in Computer Science preferred.",
      ),
      facts,
      DEFAULT_RULES,
    );
    expect(find(both, "degree")).toMatchObject({ state: "conflict" });
  });
  it("reads places", () => {
    expect(readPlace("Bengaluru")).toBe("india");
    expect(readPlace("Remote, India")).toBe("india");
    expect(readPlace("San Francisco; Hyderabad")).toBe("india");
    expect(readPlace("Remote")).toBe("remote_unstated");
    expect(readPlace("Remote, APAC")).toBe("remote_open");
    expect(readPlace("Remote - US")).toBe("elsewhere");
    expect(readPlace("Berlin, Germany")).toBe("elsewhere");
  });
  it("reads experience, and ignores company age", () => {
    expect(readYears("3+ years of experience with Go")?.years).toBe(3);
    expect(
      readYears("Join our platform team. Requires 2+ years of experience.")
        ?.years,
    ).toBe(2);
    expect(readYears("0-2 years of professional experience")?.years).toBe(0);
    expect(readYears("3–5+ years of expertise in Python")?.years).toBe(3);
    expect(
      readYears("We have been building software for over 10 years"),
    ).toBeNull();
  });
  it("reads levels", () => {
    expect(readLevel("Senior Software Engineer")).toBe("senior");
    expect(readLevel("Software Engineer Intern")).toBe("early");
    expect(readLevel("Software Engineer II")).toBe("senior");
    expect(readLevel("Software Development Test Engineer - II")).toBe("senior");
    expect(readLevel("Applied Scientist III - Search")).toBe("senior");
    expect(readLevel("Technical Support Engineer I/II")).not.toBe("senior");
    expect(readLevel("SDE-1")).toBe("early");
    expect(readLevel("Software Engineer")).toBe("open");
  });
  it("never turns a stipend into a CTC", () => {
    const pay = readPay("Stipend: ₹40,000 per month for six months.");
    expect(pay.stipend).toMatchObject({ low: 40000, high: 40000 });
    expect(pay.ctc).toBeNull();
    const both = readPay(
      "Stipend of ₹50,000/month. Full-time CTC ₹12-18 LPA after conversion.",
    );
    expect(both.stipend?.low).toBe(50000);
    expect(both.ctc).toMatchObject({ low: 1200000, high: 1800000 });
  });
  it("compares CGPA only on the same scale", () => {
    const read = (text: string) =>
      find(
        checkEligibility(post("Intern", text), facts, DEFAULT_RULES),
        "cgpa",
      );
    expect(read("Minimum CGPA of 7.5 required")?.state).toBe("satisfied");
    expect(read("Minimum GPA 3.5/4.0")?.state).toBe("conflict");
    expect(read("60% throughout")).toMatchObject({
      state: "missing",
      needsAnswer: "percentage",
    });
  });
});

describe("jobs that charge you", () => {
  const fee = (text: string) =>
    find(
      checkEligibility(post("Data Intern", text), facts, DEFAULT_RULES),
      "fee",
    );

  it("rules them out and quotes the posting", () => {
    const found = fee(
      "Learn React.\nA training fee of ₹6,000 is payable by candidates.",
    );
    expect(found?.state).toBe("excluded");
    expect(found?.excerpt).toContain("₹6,000");
    expect(fee("Fee: A basic minimum server fee is applicable")?.state).toBe(
      "excluded",
    );
  });

  it("leaves employers alone who say they never charge", () => {
    for (const text of [
      "No application, registration or training fee is required.",
      "Our recruiters will never charge a candidate a registration fee, hiring fee, or any other fee.",
      "We reimburse course fees up to a limit.",
      "Track rent, security deposits and lock-in periods.",
    ])
      expect(fee(text)).toBeUndefined();
  });
});

describe("employer names", () => {
  it("drops board and company-form words", () => {
    expect(cleanEmployer("Rubrik Job Board")).toBe("Rubrik");
    expect(cleanEmployer("HackerRank Careers")).toBe("HackerRank");
    expect(cleanEmployer("Gusto, Inc.")).toBe("Gusto");
    expect(cleanEmployer("Razorpay Software Private Limited")).toBe("Razorpay");
    expect(cleanEmployer("New Relic")).toBe("New Relic");
  });
});

describe("role fit", () => {
  it("sorts titles into families", () => {
    expect(readFamily("Software Engineer Intern").family).toBe("core");
    expect(readFamily("Developer Advocate").family).toBe("adjacent");
    expect(readFamily("Graduate Engineer Trainee").family).toBe("adjacent");
    expect(readFamily("Associate - Motor Insurance").family).toBe("off");
    expect(readFamily("Engineering Recruiter").family).toBe("off");
    expect(readFamily("Sales Development Representative").family).toBe("off");
  });
  it("does not confuse similar names", () => {
    expect(skillsIn("JavaScript and React")).toEqual(["JavaScript", "React"]);
    expect(skillsIn("You will go far with us")).not.toContain("Go");
    expect(skillsIn("Backend in Go, Rust")).toEqual(
      expect.arrayContaining(["Go", "Rust"]),
    );
  });
  it("counts only confirmed proof", () => {
    const text = `Python and Kubernetes. ${"We build tools for developers. ".repeat(15)}`;
    const item = (status: ProofItem["status"]) => [
      { ...proof("p", "Python tool on Kubernetes"), status },
    ];
    expect(
      scoreFit("Engineer", text, item("confirmed"), []).skills[0].proofIds,
    ).toHaveLength(1);
    expect(
      scoreFit("Engineer", text, item("unconfirmed"), []).skills[0].proofIds,
    ).toHaveLength(0);
  });
});

function proof(id: string, text: string, group = "Project"): ProofItem {
  return {
    id,
    group,
    text,
    sourceUrl: null,
    linkStatus: "ok",
    linkCheckedAt: null,
    status: "confirmed",
    skills: skillsIn(`${group} ${text}`),
    domains: [],
    origin: "test",
  };
}

describe("claims", () => {
  const items = [
    proof(
      "a",
      "Added per-request latency (durationMs) to the request log used to catch performance regressions",
      "cBioPortal | Java, SQL",
    ),
    proof(
      "b",
      "Authored 23 pull requests to the backend; 10 merged by maintainers",
      "cBioPortal | Java, SQL",
    ),
  ];
  it("passes a defensible sentence and blocks an invented number", () => {
    const [good, invented] = checkClaims(
      "I added per-request latency to the cBioPortal request log. I reduced cBioPortal request latency by 40%.",
      items,
      [],
    );
    expect(good).toMatchObject({ ok: true, proofId: "a" });
    expect(invented.ok).toBe(false);
    expect(invented.reason).toContain("40%");
  });
  it("does not join numbers from different proof", () => {
    expect(
      checkClaims(
        "I authored 10 pull requests to the cBioPortal backend and 23 merged.",
        [items[0]],
        [],
      )[0].ok,
    ).toBe(false);
  });
  it("blocks a skill that was never shown", () => {
    expect(
      checkClaims("I built backend services in Rust.", items, [])[0].reason,
    ).toContain("Rust");
  });
  it("respects a claim you blocked, and warns about a dead link", () => {
    const blocked = { ...items[1], status: "blocked" as const };
    expect(
      checkClaims(
        "I authored 23 pull requests to the backend.",
        [blocked],
        [],
      )[0].reason,
    ).toContain("blocked");
    const dead = { ...items[1], linkStatus: "broken" as const };
    expect(
      checkClaims("I authored 23 pull requests to the backend.", [dead], [])[0]
        .reason,
    ).toContain("link is dead");
  });
});

describe("form questions (CloudSEK)", () => {
  const saved = (intent: string, value: string, context = "") => ({
    intent,
    context,
    value,
    unit: "inr_per_month" as const,
    approvedAt: "2026-12-31T00:00:00.000Z",
    expiresAt: null,
    stale: false,
  });
  it("leaves CTC blank when only a stipend is known", () => {
    const rows = buildSheet(
      [
        {
          label: "What is your current CTC?",
          required: true,
          type: "input_text",
        },
        {
          label: "What is your expected CTC?*",
          required: true,
          type: "input_text",
        },
        {
          label: "What is your notice period?",
          required: false,
          type: "input_text",
        },
        {
          label: "Are you comfortable working from our Bangalore office?",
          required: true,
          type: "select",
        },
      ],
      "CloudSEK",
      "Bengaluru",
      [
        saved("stipend_min", "20000"),
        saved("expected_stipend", "25000", "CloudSEK"),
      ],
    );
    expect(rows.map((row) => row.intent)).toEqual([
      "current_ctc",
      "expected_ctc",
      "notice_period",
      "location_ok",
    ]);
    expect(
      rows.every((row) => row.status === "needs_you" && row.value === null),
    ).toBe(true);
  });
  it("keeps private and consent questions for you", () => {
    expect(readQuestion("Gender", "X", "").personal).toBe(true);
    expect(
      readQuestion("I consent to the privacy policy", "X", "").consent,
    ).toBe(true);
  });
  it("asks for work permission per country", () => {
    const us = readQuestion(
      "Are you authorized to work in the United States?",
      "X",
      "Remote",
    );
    const india = readQuestion(
      "Are you legally authorized to work in India?",
      "X",
      "Remote",
    );
    expect([us.context, india.context]).toEqual(["united states", "india"]);
  });
});

describe("deadlines and email", () => {
  const at = "2026-12-31T04:00:00.000Z";
  it("reads an assessment that expires in three hours", () => {
    expect(
      readDeadline("Your assessment link expires in 3 hours.", at)?.at,
    ).toBe("2026-12-31T07:00:00.000Z");
  });
  it("respects the written time zone", () => {
    expect(
      readDeadline("Complete it by 3 January 2027, 5:00 PM PST", at)?.at,
    ).toBe("2027-01-04T01:00:00.000Z");
    expect(
      readDeadline("Complete it by Jan 3, 2027 at 5:00 PM IST", at)?.at,
    ).toBe("2027-01-03T11:30:00.000Z");
  });
  it("says so when no zone was written", () => {
    const due = readDeadline("Deadline: 3 January", at);
    expect(due?.at).toBe("2027-01-03T18:29:00.000Z");
    expect(due?.zone).toContain("none was written");
  });
  it("does not pick between two applications at one employer", () => {
    const job = (id: string, title: string) =>
      ({
        id,
        employer: "Juspay",
        title,
        requisitionId: id,
        location: "",
      }) as never;
    const jobs = [
      job("DEV-BE02", "Backend Engineer"),
      job("DEV-BE04", "Backend Engineer"),
    ];
    const vague = matchOpenings(
      "Juspay online assessment for Backend Engineer",
      jobs,
    );
    expect(vague.openingId).toBeNull();
    expect(vague.candidates).toHaveLength(2);
    expect(matchOpenings("Juspay assessment, DEV-BE04", jobs).openingId).toBe(
      "DEV-BE04",
    );
  });
  it("sorts emails", () => {
    expect(readKind("Unfortunately we will not be moving forward")).toBe(
      "rejection",
    );
    expect(readKind("Your HackerRank test")).toBe("assessment");
    expect(readKind("Thank you for applying to Acme")).toBe("receipt");
  });
});

describe("reading outside text", () => {
  it("reads a LaTeX resume without its commands", () => {
    const resume = parseResume(String.raw`\begin{document}
\section{Experience}
\resumeSubheading{Portal}{Jun 2026}{Contributor $|$ Java, SQL}{Remote}
\resumeItem{Fixed \textbf{2 bugs} in \texttt{/api/studies}. \href{https://example.com/pr}{[PR]}}
\section{Technical Skills}
\begin{itemize}\small\item{\textbf{Languages:} Java, Python \\ \textbf{Tools:} Docker}\end{itemize}
\end{document}`);
    expect(resume.items).toEqual([
      {
        group: "Portal | Java, SQL",
        text: "Fixed 2 bugs in /api/studies.",
        url: "https://example.com/pr",
      },
    ]);
    expect(resume.listed.sort()).toEqual(["Docker", "Java", "Python"]);
  });
  it("reads the lines of a PDF resume with their links", () => {
    const resume = parseResume(
      [
        "Asha Example",
        "asha@example.com, github.com/example <https://github.com/example>",
        "Education",
        "Example Institute, Pune, 2024 – 2028",
        "Experience",
        "Portal, Jun 2026 <https://example.com/portal>",
        "Contributor, Remote",
        "• Fixed 2 bugs in /api/studies. [PR] <https://example.com/pr>",
        "• Wrote 14 tests for the parser",
        "Projects",
        "Crawler | Python, Redis, 2025",
        "• Read 10,000 pages an hour",
        "Technical Skills",
        "Languages: Java, Python",
      ].join("\n"),
    );
    expect(resume.items).toEqual([
      {
        group: "Education",
        text: "Example Institute, Pune, 2024 – 2028",
        url: null,
      },
      {
        group: "Portal, Jun 2026 | Contributor, Remote",
        text: "Fixed 2 bugs in /api/studies.",
        url: "https://example.com/pr",
      },
      {
        group: "Portal, Jun 2026 | Contributor, Remote",
        text: "Wrote 14 tests for the parser",
        url: "https://example.com/portal",
      },
      {
        group: "Crawler | Python, Redis, 2025",
        text: "Read 10,000 pages an hour",
        url: null,
      },
    ]);
    expect(resume.listed.sort()).toEqual(["Java", "Python"]);
  });
  it("reads job data embedded in a page", () => {
    const job = readJobPosting(
      `<script type="application/ld+json">{"@type":"JobPosting","title":"SDE Intern","hiringOrganization":{"name":"Acme"},"jobLocation":{"address":{"addressLocality":"Pune","addressCountry":"IN"}},"description":"<p>Hi</p>"}</script>`,
    );
    expect(job).toMatchObject({
      title: "SDE Intern",
      employer: "Acme",
      location: "Pune, India",
      description: "Hi",
    });
  });
  it("strips scripts from job text", () => {
    expect(
      htmlToText("&lt;p&gt;Hello&lt;/p&gt;&lt;script&gt;bad()&lt;/script&gt;"),
    ).toBe("Hello");
  });
  it("parses quoted CSV and refuses private addresses", () => {
    expect(parseCsv('a,"b, ""c"""\r\nd,e')).toEqual([
      ["a", 'b, "c"'],
      ["d", "e"],
    ]);
    for (const ip of [
      "127.0.0.1",
      "10.1.1.1",
      "192.168.0.2",
      "169.254.169.254",
      "::1",
      "fd00::1",
      "::ffff:127.0.0.1",
      "::ffff:7f00:1",
      "64:ff9b::7f00:1",
      "2002:7f00:1::",
    ])
      expect(isPrivateAddress(ip)).toBe(true);
    expect(isPrivateAddress("140.82.121.4")).toBe(false);
    expect(isPrivateAddress("2606:4700::6810:84e5")).toBe(false);
  });
});

describe("real sentences the rules used to misread", () => {
  it.each([
    ["Graduating December 2027 or Spring 2028", [2027, 2028], null],
    ["You will graduate between fall 2027 and summer 2028", [2027, 2028], null],
    ["Expected graduation date by June 2028", [2028], "before"],
    ["Graduating December 2027 or later", [2027], "after"],
    ["Graduating in 2027 and seeking a job after graduation", [2027], null],
    ["Graduates join our Summer 2027 internship", [], null],
  ])("reads the batch in: %s", (text, years, open) => {
    const batch = readBatches(text);
    expect(batch.years).toEqual(years);
    expect(batch.open).toBe(open);
  });

  it("never hides a job from a graduate inside a two-year range", () => {
    const checks = checkEligibility(
      {
        title: "Engineering Intern",
        location: "Bengaluru, India",
        description: "Graduating December 2027 or Spring 2028.",
      },
      { ...facts, gradMonth: "2028-05" },
      DEFAULT_RULES,
    );
    expect(checks.find((item) => item.key === "gradBatch")?.state).toBe(
      "satisfied",
    );
  });

  it.each([
    ["Degree in Computer Science, Engineering, or related field", "satisfied"],
    ["Bachelor's degree in Computer Science and Engineering", "conflict"],
    ["Bachelor's degree in Software Engineering", "conflict"],
  ])("reads the branch in: %s", (description, state) => {
    const checks = checkEligibility(
      { title: "Intern", location: "Pune, India", description },
      { ...facts, branch: "Civil Engineering" },
      DEFAULT_RULES,
    );
    expect(checks.find((item) => item.key === "degree")?.state).toBe(state);
  });

  it("does not take the founders' experience for a requirement", () => {
    expect(
      readYears(
        "Founded by senior scientists and alumni with over 20 years of experience in rockets.",
      ),
    ).toBeNull();
  });
});
