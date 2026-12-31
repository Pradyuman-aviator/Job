/**
 * The optional Coach. It counts actions, which you control, and never
 * predicts whether an employer will reply. There are no streaks to lose.
 */
import type { CoachState } from "@shared/agent-types";
import { type Posting, readPay } from "./eligibility";
import { evaluateAll, loadOpenings } from "./evaluate";
import { countEvents, get, readKv, tenant, writeKv } from "./store";
import { dayInIndia } from "./today";

export function weekStart(at = new Date()): string {
  const day = new Date(`${dayInIndia(at)}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
  return day.toISOString().slice(0, 10);
}

export type Goals = CoachState["goals"];
const GOALS: Goals = { applications: 5, messages: 3, practice: 2 };

export const saveWeekPlan = (
  plan: NonNullable<CoachState["plan"]>,
  goals: Goals,
) => writeKv("week_plan", { week: weekStart(), plan, goals });

const middle = (values: number[]) =>
  [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const inr = (value: number) => `₹${Math.round(value).toLocaleString("en-IN")}`;

export function payRanges(
  posts: Array<Pick<Posting, "description">>,
): CoachState["pay"] {
  const pay = posts.map((post) => readPay(post.description));
  const row = (
    label: string,
    ranges: Array<{ low: number; high: number } | null>,
  ) => {
    const found = ranges.filter(
      (range): range is { low: number; high: number } => range !== null,
    );
    return found.length === 0
      ? []
      : [
          {
            label,
            low: inr(middle(found.map((range) => range.low))),
            high: inr(middle(found.map((range) => range.high))),
            jobs: found.length,
          },
        ];
  };
  return [
    ...row(
      "Monthly stipend",
      pay.map((item) => item.stipend),
    ),
    ...row(
      "Yearly CTC",
      pay.map((item) => item.ctc),
    ),
  ];
}

export function readCoach(): CoachState {
  const week = weekStart();
  const since = new Date(Date.parse(`${week}T00:00:00+05:30`)).toISOString();
  const saved = readKv<{
    week: string;
    plan: CoachState["plan"];
    goals: Goals;
  } | null>("week_plan", null);
  const goals = saved?.goals ?? GOALS;
  const gaps = new Map<string, number>();
  const wanted = evaluateAll().filter(
    (item) => item.verdict !== "excluded" && item.fit.family === "core",
  );
  for (const item of wanted)
    for (const skill of item.fit.skills)
      if (skill.required && skill.proofIds.length === 0 && !skill.listed)
        gaps.set(skill.skill, (gaps.get(skill.skill) ?? 0) + 1);
  const ids = new Set(wanted.map((item) => item.opening.id));
  const count = (where: string) =>
    Number(
      get(
        `SELECT COUNT(*) n FROM agent_openings WHERE tenant_id=? AND ${where}`,
        tenant(),
      )?.n ?? 0,
    );
  return {
    weekOf: week,
    // Last week's plan is kept as a starting point, not as a failure.
    plan: saved?.plan ?? null,
    actions: [
      {
        label: "Applications sent",
        done: countEvents("application", since),
        goal: goals.applications,
      },
      {
        label: "People messaged",
        done: countEvents("message", since),
        goal: goals.messages,
      },
      {
        label: "Practice sessions",
        done: countEvents("practice", since),
        goal: goals.practice,
      },
    ],
    goals,
    rejections: Number(
      get(
        "SELECT COUNT(*) n FROM agent_inbox WHERE tenant_id=? AND kind='rejection' AND received_at>=?",
        tenant(),
        since,
      )?.n ?? 0,
    ),
    gaps: [...gaps]
      .map(([skill, jobs]) => ({ skill, jobs }))
      .sort((a, b) => b.jobs - a.jobs)
      .slice(0, 6),
    pay: payRanges(
      loadOpenings()
        .map((item) => item.opening)
        .filter((item) => ids.has(item.id)),
    ),
    results: {
      reviewMinutes: countEvents("review_minute", "2000"),
      shown: count("first_shown_on IS NOT NULL"),
      pursued: count("decision='pursue'"),
      corrections: countEvents("correction", "2000"),
    },
  };
}
