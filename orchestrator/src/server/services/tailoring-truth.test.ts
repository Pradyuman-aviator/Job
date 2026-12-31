import type { ResumeProfile } from "@shared/types";
import { describe, expect, it } from "vitest";
import {
  keepReplyToResume,
  keepToResume,
  sentenceChecker,
} from "./tailoring-truth";

const job = (company: string, position: string, summary: string) => ({
  id: company,
  company,
  position,
  summary,
  location: "",
  date: "",
  visible: true,
});
const skill = (name: string, keywords: string[]) => ({
  id: name,
  name,
  keywords,
  description: "",
  level: 0,
  visible: true,
});

const profile: ResumeProfile = {
  basics: { name: "Asha Rao", summary: "Engineer who likes data." },
  sections: {
    experience: {
      items: [
        job(
          "Northwind",
          "Software Engineer",
          "<p>Built recommendation systems in Python. Go services for 40 teams.</p>",
        ),
        job("Contoso", "Data Intern", "<p>Cleaned survey data with SQL.</p>"),
      ],
    },
    skills: {
      items: [skill("Code", ["Python", "ReactJS", "Machine Learning"])],
    },
  },
};
const POSTING =
  "Cyber Security Analyst. Needs firewalls, penetration testing, network protocols, Rust and OSINT.";
const run = (
  part: Partial<Parameters<typeof keepToResume>[0]>,
  person = profile,
) =>
  keepToResume(
    { headline: "", summary: "", skills: [], ...part },
    person,
    POSTING,
  );

describe("keepToResume", () => {
  it("never puts the job's title on the resume", () => {
    expect(run({ headline: "Cyber Security Analyst" }).headline).toBe(
      "Software Engineer",
    );
    expect(run({ headline: "data intern" }).headline).toBe("Data Intern");
  });

  it("does not promote anyone", () => {
    expect(run({ headline: "Senior Software Engineer" }).headline).toBe(
      "Software Engineer",
    );
  });

  it("drops skills the resume does not have", () => {
    expect(
      run({
        skills: [
          {
            name: "Network Security",
            keywords: ["Firewall", "Python", "OSINT", "Sleepless Nights"],
          },
          { name: "Languages", keywords: ["Rust", "SQL", "Go"] },
        ],
      }).skills,
    ).toEqual([
      { name: "Code", keywords: ["Python"] },
      { name: "Languages", keywords: ["SQL", "Go"] },
    ]);
  });

  it("accepts another spelling of the same skill", () => {
    expect(
      run({ skills: [{ name: "Code", keywords: ["React", "ML"] }] }).skills,
    ).toEqual([{ name: "Code", keywords: ["React", "ML"] }]);
  });

  it("does not read everyday words as skills", () => {
    const person: ResumeProfile = {
      sections: {
        experience: {
          items: [job("Fabrikam", "Clerk", "Helped teams go to market.")],
        },
      },
    };
    expect(
      run({ skills: [{ name: "Skills", keywords: ["Go"] }] }, person).skills,
    ).toEqual([]);
  });

  it("keeps the person's own skills when nothing the model wrote is true", () => {
    expect(
      run({ skills: [{ name: "Security", keywords: ["VPN", "IDS"] }] }).skills,
    ).toEqual([
      { name: "Code", keywords: ["Python", "ReactJS", "Machine Learning"] },
    ]);
  });

  it("keeps true sentences and removes the others", () => {
    expect(
      run({
        summary:
          "Software engineer who built recommendation systems at Northwind. Proven track record in Python. Knows network protocols and penetration testing. Supported 400 teams. Five years of Python.",
      }).summary,
    ).toBe("Software engineer who built recommendation systems at Northwind.");
  });

  it("does not credit one employer with work done at another", () => {
    expect(
      run({
        summary:
          "Built recommendation systems at Contoso. Cleaned survey data at Contoso.",
      }).summary,
    ).toBe("Cleaned survey data at Contoso.");
  });

  it("does not turn anyone into a leader", () => {
    expect(
      run({ summary: "Engineer who led engineering teams at Northwind." })
        .summary,
    ).toBe("Engineer who likes data.");
  });

  it("falls back to the person's own summary", () => {
    expect(
      run({ summary: "Expert in firewalls. Worked at Google." }).summary,
    ).toBe("Engineer who likes data.");
  });

  it("does not count hidden entries as proof", () => {
    const person: ResumeProfile = {
      sections: {
        experience: {
          items: [
            { ...job("Fabrikam", "Rust Developer", "Rust"), visible: false },
          ],
        },
      },
    };
    expect(
      run(
        {
          headline: "Rust Developer",
          skills: [{ name: "Skills", keywords: ["Rust"] }],
        },
        person,
      ),
    ).toEqual({ headline: "", summary: "", skills: [] });
  });
});

describe("keepReplyToResume", () => {
  const reply = (text: string, request = "Write a cover letter", also = "") =>
    keepReplyToResume(text, request, profile, POSTING, also);

  it("removes a promotion and feelings from a letter", () => {
    const { text, removed } = reply(
      [
        "Dear Hiring Team,",
        "",
        "I am applying for the Cyber Security Analyst role at Fabrikam.",
        "",
        "At Northwind I built recommendation systems in Python. I moved from Data Intern to leading engineering teams at Northwind and Contoso. I am passionate about cybersecurity.",
        "",
        "* **Network Security:** I cleaned survey data with SQL at Contoso.",
        "* **Firewalls:** I have hands-on experience with firewalls.",
        "",
        "Thank you for reading my application.",
        "",
        "Sincerely,",
        "Asha Rao",
        "",
        "---",
        "",
        "*Note: This letter was written strictly from your resume.*",
      ].join("\n"),
    );
    expect(text).toBe(
      [
        "Dear Hiring Team,",
        "",
        "I am applying for the Cyber Security Analyst role at Fabrikam.",
        "",
        "At Northwind I built recommendation systems in Python.",
        "",
        "* I cleaned survey data with SQL at Contoso.",
        "",
        "Thank you for reading my application.",
        "",
        "Sincerely,",
        "Asha Rao",
      ].join("\n"),
    );
    expect(removed.map((item) => item.reason)).toEqual([
      expect.stringContaining("leading engineering teams"),
      expect.any(String),
      expect.any(String),
    ]);
  });

  it("does not let a polite opening carry a claim", () => {
    expect(
      reply(
        "Dear Team,\n\nI am writing to apply, with experience in penetration testing.",
      ).removed,
    ).toHaveLength(1);
  });

  it("believes what the person typed", () => {
    const said = "I led a team of 4 volunteers at Northwind.";
    expect(reply(`Hi Ravi,\n\n${said}`).removed).toHaveLength(1);
    expect(
      reply(`Hi Ravi,\n\n${said}`, "Write a message", said).removed,
    ).toEqual([]);
  });

  it("leaves advice alone", () => {
    const advice =
      "The job needs firewalls, and your resume does not show them. I would learn penetration testing first.";
    expect(reply(advice, "What am I missing?")).toEqual({
      text: advice,
      removed: [],
    });
  });
});

describe("sentenceChecker for letters", () => {
  const check = sentenceChecker(profile, POSTING, "letter");

  it("accepts only the resume's own facts", () => {
    expect(
      check("I built recommendation systems in Python at Northwind."),
    ).toBeNull();
    expect(check("At Northwind I delighted customers.")).toContain("delighted");
    expect(check("I managed a team of engineers at Northwind.")).not.toBeNull();
  });

  it("does not join facts from two places", () => {
    expect(
      check("I cleaned survey data for recommendation systems."),
    ).toContain("one place");
    expect(
      check("I built recommendation systems at Northwind and Contoso."),
    ).toContain("Northwind Contoso");
  });
});
