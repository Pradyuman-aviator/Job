import { describe, expect, it } from "vitest";
import {
  type Hit,
  peopleQueries,
  readLinkedInHit,
  worksNow,
} from "./web-people";

const hit = (title: string, snippet = "", path = "in/asha-rao-1"): Hit => ({
  title,
  snippet,
  url: `https://in.linkedin.com/${path}?trk=x`,
});

describe("reading who works there from one line", () => {
  it.each([
    ["Head of Talent at Acme", true],
    ["SDE 2 @Acme, building payments", true],
    ["Experience: Acme", true],
    ["Recruiter | Acme", true],
    ["Talent Leader | Ex-Acme, Globex", false],
    ["Formerly at Acme, now at Globex", false],
    ["200 hires across Globex & Acme", false],
    ["Recruiter at Acmetron", false],
    ["Loves tea", false],
  ])("%s", (line, expected) => expect(worksNow(line, "Acme")).toBe(expected));
});

describe("reading a LinkedIn result", () => {
  it("keeps a recruiter who works there now", () => {
    const person = readLinkedInHit(
      hit("Asha Rao - Talent Acquisition at Acme | LinkedIn"),
      "Acme",
    );
    expect(person).toMatchObject({
      name: "Asha Rao",
      about: "Talent Acquisition at Acme",
      source: { url: "https://www.linkedin.com/in/asha-rao-1" },
    });
    expect(person?.why).toContain("check the profile");
  });

  it("puts people who hire above others", () => {
    const score = (role: string) =>
      readLinkedInHit(hit(`Asha Rao - ${role} at Acme`), "Acme")?.score ?? 0;
    expect(score("Recruiter")).toBeGreaterThan(score("Engineer"));
  });

  it.each([
    ["someone who left", "Raj Paul - Talent Leader | Ex-Acme"],
    ["someone elsewhere", "Raj Paul - Recruiter at Globex"],
    ["a title that is not a name", "Senior Recruiter | US IT - LinkedIn"],
  ])("drops %s", (_what, title) =>
    expect(readLinkedInHit(hit(title), "Acme")).toBeNull());

  it("drops someone whose newer line says they left", () =>
    expect(
      readLinkedInHit(
        hit("Raj Paul - Recruiter at Globex", "Ex-Acme · Experience: Acme"),
        "Acme",
      ),
    ).toBeNull());

  it("keeps a post that offers referrals, and says it may be old", () => {
    const post = (text: string) =>
      readLinkedInHit(
        hit(`Asha Rao on LinkedIn: ${text}`, "", "posts/asha-rao_1"),
        "Acme",
      );
    expect(post("Acme is hiring, happy to refer")?.why).toContain("may be old");
    expect(post("Acme won a prize")).toBeNull();
  });

  it("never keeps an email address or a phone number", () => {
    const person = readLinkedInHit(
      hit("Asha Rao - Recruiter at Acme asha@acme.example +91 98765 43210"),
      "Acme",
    );
    expect(JSON.stringify(person)).not.toMatch(/asha@|98765/);
  });
});

it("asks only about the employer and the job", () => {
  const queries = peopleQueries("Acme", "Backend Intern (2027)");
  expect(queries).toHaveLength(4);
  for (const query of queries) expect(query).toMatch(/Acme/);
  expect(queries[1]).toContain("Backend India");
});
