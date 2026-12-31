// @vitest-environment node
import type { Opening, ProofItem } from "@shared/agent-types";
import { describe, expect, it, vi } from "vitest";
import { checkClaims } from "./claims";
import type { Chat, Toolbox } from "./qwen";
import {
  alumniLink,
  draftToStranger,
  type Found,
  findReferrers,
  isEmployersOrg,
  pickBest,
  type Read,
  roleBeside,
  worksThere,
} from "./referrers";

vi.mock("@server/db/index", () => ({ db: {} }));
vi.mock("@server/repositories/jobs", () => ({}));

const job = {
  title: "Backend Intern",
  employer: "Acme",
  description: "You will write Python.",
};
const org = {
  login: "acme",
  name: "Acme Inc",
  blog: "https://www.acme.example",
  html_url: "https://github.com/acme",
};
const repo = (name: string, language: string) => ({
  name,
  full_name: `acme/${name}`,
  html_url: `https://github.com/acme/${name}`,
  language,
  description: "",
  topics: [],
  fork: false,
  archived: false,
});
const person = (login: string, company: string | null, bio = "") => ({
  login,
  name: `${login} Example`,
  company,
  bio,
  location: null,
  html_url: `https://github.com/${login}`,
});
const by = (login: string, type = "User") => ({ author: { login, type } });

const PAGES: Record<string, unknown> = {
  "/orgs/acme": org,
  "/orgs/acme/repos?sort=pushed&per_page=50": [
    repo("site", "Ruby"),
    repo("engine", "Python"),
  ],
  "/orgs/acme/public_members?per_page=100": [{ login: "Meena" }],
  "/users/Meena": person("Meena", null, "mail me: meena@acme.example"),
  "/users/Ravi": person("Ravi", "@acme"),
  "/users/Visitor": person("Visitor", null),
  "/users/Mover": person("Mover", "Globex"),
};
const read: Read = async <T>(path: string) => {
  if (path.startsWith("/repos/acme/engine/commits"))
    return [
      by("Ravi"),
      by("Ravi"),
      by("Visitor"),
      by("Mover"),
      by("acme-ci[bot]", "Bot"),
    ] as T;
  if (path.startsWith("/repos/")) return [] as T;
  if (!(path in PAGES)) throw new Error("Not on GitHub");
  return PAGES[path] as T;
};
const site: Record<string, { text: string; links?: string[][] }> = {
  "https://acme.example": {
    text: "Home",
    links: [["Our team", "https://acme.example/team"]],
  },
  "https://acme.example/team": {
    text: "Asha Rao Talent Partner. Kiran Dev, CTO at Globex: we love Acme.",
  },
};
const toolbox: Toolbox = {
  tools: [],
  close: async () => undefined,
  call: async (_name, input) => {
    const page = site[String(input.url)];
    return page
      ? {
          ok: true,
          text: JSON.stringify({
            url: input.url,
            title: "Acme team",
            text: page.text,
            links: (page.links ?? []).map(([text, url]) => ({ text, url })),
          }),
        }
      : { ok: false, text: "" };
  },
};
const ask: Chat = async () => ({
  role: "assistant",
  content: JSON.stringify({
    people: [
      { name: "Asha Rao", role: "Talent Partner" },
      { name: "Kiran Dev", role: "CTO" },
      { name: "Invented Person", role: "Recruiter" },
    ],
  }),
});

describe("finding people to ask", () => {
  it("keeps only people a public page ties to the employer", async () => {
    const { people, notes } = await findReferrers(job, { read, toolbox, ask });
    expect(people.map((item) => item.name).sort()).toEqual([
      "Asha Rao",
      "Meena Example",
      "Ravi Example",
    ]);
    expect(notes).toEqual([
      "The web was not searched, because the search engine is off.",
    ]);
    for (const found of people)
      expect(found.sources[0].url).toMatch(/^https:\/\//);
    expect(JSON.stringify(people)).not.toContain("meena@");
  });

  it("searches the whole web and joins what it finds", async () => {
    const asked: string[] = [];
    const { people, notes } = await findReferrers(job, {
      read,
      ask,
      web: true,
      wait: 0,
      toolbox: {
        ...toolbox,
        call: async (name, input) => {
          if (name !== "search_web") return toolbox.call(name, input);
          asked.push(String(input.query));
          return {
            ok: true,
            text: JSON.stringify({
              results: [
                {
                  title: "Tara Sen - Recruiter at Acme | LinkedIn",
                  url: "https://in.linkedin.com/in/tara-sen",
                  snippet: "",
                },
                {
                  title: "Old Timer - Recruiter | Ex-Acme",
                  url: "https://in.linkedin.com/in/old-timer",
                  snippet: "",
                },
              ],
            }),
          };
        },
      },
    });
    expect(asked).toHaveLength(4);
    expect(people[0]).toMatchObject({ name: "Tara Sen" });
    expect(people.map((item) => item.name)).not.toContain("Old Timer");
    expect(people.map((item) => item.name)).toContain("Ravi Example");
    expect(notes).toEqual([]);
  });

  it("says so when the search engine does not answer", async () => {
    const { people, notes } = await findReferrers(job, {
      read,
      ask,
      toolbox,
      web: true,
      wait: 0,
    });
    expect(notes.join(" ")).toContain("web search did not answer");
    expect(people.length).toBeGreaterThan(0);
  });

  it("does not list you", async () => {
    const { people } = await findReferrers(job, {
      read,
      toolbox: null,
      ask,
      notMe: "ravi",
    });
    expect(people.map((item) => item.name)).toEqual(["Meena Example"]);
  });

  it("says what was not read instead of saying nobody works there", async () => {
    const { people, notes } = await findReferrers(job, {
      read: async () => {
        throw new Error(
          "GitHub allows a limited number of free reads an hour.",
        );
      },
      toolbox: null,
      ask,
    });
    expect(people).toEqual([]);
    expect(notes.join(" ")).toContain("limited number");
    expect(notes.join(" ")).toContain("WebCrawler is off");
  });

  it("keeps whom it found when the limit is reached midway", async () => {
    const { people, notes } = await findReferrers(job, {
      read: async <T>(path: string) => {
        if (path === "/users/Visitor")
          throw new Error("GitHub allows a limited number of reads.");
        return read<T>(path);
      },
      toolbox,
      ask,
    });
    expect(people.map((item) => item.name).sort()).toEqual([
      "Asha Rao",
      "Meena Example",
      "Ravi Example",
    ]);
    expect(notes.join(" ")).toContain("not read to the end");
  });

  it("does not trust an organisation that only shares the name", () => {
    expect(isEmployersOrg(org, "Acme")).toBe(true);
    expect(
      isEmployersOrg({ ...org, blog: "https://a-fan.example" }, "Acme"),
    ).toBe(false);
    expect(
      isEmployersOrg({ ...org, name: "Acme Fans", login: "fans" }, "Acme"),
    ).toBe(false);
  });

  it.each([
    ["@acme", "", true],
    ["Acme Inc, Pune", "", true],
    ["Globex", "", false],
    [null, "Loves tea", null],
    [null, "Ex-Acme, now travelling", false],
    ["Acme", "Formerly at Acme", false],
  ])("reads company %s and bio “%s”", (company, bio, expected) =>
    expect(worksThere({ company, bio }, "Acme", "acme")).toBe(expected));

  it("drops a name that a page ties to another company", () => {
    const text = "**Jo Li** CTO at Globex. **Sam Roy** Data Engineer";
    expect(roleBeside(text, "Jo Li", "CTO", "Acme")).toBeNull();
    expect(roleBeside(text, "Sam Roy", "Data Engineer", "Acme")).toBe(
      "Data Engineer",
    );
    expect(roleBeside(text, "Sam Roy", "Recruiter", "Acme")).toBe("");
  });

  it("shows colleagues before the fifth recruiter", () => {
    const person = (name: string, about: string, score: number): Found => ({
      name,
      about,
      why: "",
      hook: "",
      sources: [{ label: name, url: name }],
      score,
    });
    const names = pickBest([
      ...["A", "B", "C", "D", "E", "F"].map((x) =>
        person(`Hire ${x}`, "Recruiter at Acme", 9),
      ),
      person("Dev One", "Engineer at Acme", 4),
    ]).map((item) => item.name);
    expect(names).toHaveLength(7);
    expect(names.indexOf("Dev One")).toBe(4);
  });

  it("joins one person from two pages and stops at ten", () => {
    const found = (name: string, url: string, score: number): Found => ({
      name,
      about: "",
      why: url,
      hook: "",
      sources: [{ label: url, url }],
      score,
    });
    const best = pickBest([
      found("Asha Rao", "a", 30),
      found("asha rao", "b", 40),
      ...Array.from({ length: 12 }, (_, n) => n).map((n) =>
        found(`Person ${n}`, `p${n}`, n),
      ),
    ]);
    expect(best).toHaveLength(10);
    expect(best.find((item) => /asha/i.test(item.name))?.sources).toHaveLength(
      2,
    );
  });
});

describe("the message and links", () => {
  const opening = {
    title: "Backend Intern",
    employer: "Acme",
    url: "https://jobs.example/acme/12345",
  } as Opening;
  const proof = {
    id: "1",
    group: "Ledger | Python",
    text: "Built a ledger service in Python with 40 tests",
    status: "confirmed",
    skills: ["Python"],
    domains: [],
    linkStatus: "ok",
  } as unknown as ProofItem;

  it("says you have not met and claims only confirmed proof", () => {
    const hook = "your commits to engine on GitHub";
    const text = draftToStranger(opening, [proof], { name: "Ravi Shah", hook });
    expect(text).toMatch(/^Hi Ravi,\n\nWe have not met\./);
    expect(text).toContain("I built a ledger service in Python with 40 tests");
    const findings = checkClaims(
      text,
      [proof],
      [],
      [opening.url, opening.title, opening.employer, hook],
    );
    expect(findings.length).toBeGreaterThan(0);
    expect(findings.every((item) => item.ok)).toBe(true);
  });

  it("does not greet anyone by a username", () =>
    expect(draftToStranger(opening, [], { name: "xx_dev", hook: "x" })).toMatch(
      /^Hi,/,
    ));

  it("builds the alumni link from a name or the school's page", () => {
    expect(alumniLink("Acme", "Example College")).toBe(
      "https://www.linkedin.com/search/results/people/?keywords=Acme+Example+College",
    );
    expect(
      alumniLink("Acme", "https://www.linkedin.com/school/example-college/"),
    ).toBe(
      "https://www.linkedin.com/school/example-college/people/?keywords=Acme",
    );
  });
});
