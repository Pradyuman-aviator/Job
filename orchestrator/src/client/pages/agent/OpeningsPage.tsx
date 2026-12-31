import type { EvaluatedOpening, QwenJob, QwenRun } from "@shared/agent-types";
import { type FormEvent, useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { send, useAct, useAgent } from "./api";
import {
  BAND,
  day,
  Empty,
  Head,
  Loading,
  Mark,
  payLine,
  plural,
} from "./parts";

const VIEWS: Array<[string, string]> = [
  ["possible", "Could suit you"],
  ["pursuing", "Pursuing"],
  ["excluded", "Excluded by a rule"],
  ["skipped", "Skipped"],
  ["closed", "Closed"],
  ["off", "Other roles"],
];

type AddResult = {
  status: "added" | "known" | "needs_text";
  id?: string;
  reason?: string;
  title?: string;
  employer?: string;
  location?: string;
};

function AddJob() {
  const navigate = useNavigate();
  const [need, setNeed] = useState<AddResult | null>(null);
  const add = useAct((body: Record<string, string>) =>
    send<AddResult>("POST", "/openings", body),
  );
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const body = Object.fromEntries(
      [...new FormData(event.currentTarget)]
        .map(([key, value]) => [key, String(value).trim()])
        .filter(([, value]) => value),
    );
    add.mutate(body, {
      onSuccess: (result) => {
        if (result.id) navigate(`/openings/${result.id}`);
        else setNeed(result);
      },
    });
  };
  return (
    <details>
      <summary>Add a job from a link</summary>
      <form className="ja-form" onSubmit={submit}>
        <label>
          Job link
          <input name="url" type="url" required placeholder="https://" />
        </label>
        {need ? (
          <>
            <p className="ja-note">{need.reason} Paste the details below.</p>
            <div className="ja-row">
              <label>
                Job title
                <input name="title" required defaultValue={need.title} />
              </label>
              <label>
                Employer
                <input name="employer" required defaultValue={need.employer} />
              </label>
              <label>
                Place
                <input name="location" defaultValue={need.location} />
              </label>
            </div>
            <label>
              Job description
              <textarea name="description" required />
            </label>
          </>
        ) : null}
        <div>
          <button type="submit" className="main" disabled={add.isPending}>
            {add.isPending ? "Reading the page" : "Add job"}
          </button>
        </div>
      </form>
    </details>
  );
}

const STEP: Record<string, string> = {
  search_web: "Searched the web",
  find_career_page: "Looked for the careers page",
  find_jobs: "Listed jobs",
  extract_job: "Read a job",
  check_job_status: "Checked if a job is open",
  scrape: "Read a page",
};
/** The address or words a step used, without the JSON around them. */
function stepTarget(input: string): string {
  try {
    const found = Object.values(JSON.parse(input) as object).find(
      (value) => typeof value === "string",
    );
    return found ? `: ${String(found).slice(0, 90)}` : "";
  } catch {
    return "";
  }
}

function AskQwen() {
  const navigate = useNavigate();
  const query = useAgent<QwenRun | null>("/ask");
  const { data: run, refetch } = query;
  const working = run?.state === "working";
  useEffect(() => {
    if (!working) return;
    const timer = window.setInterval(() => void refetch(), 1_500);
    return () => window.clearInterval(timer);
  }, [working, refetch]);
  const ask = useAct((question: string) =>
    send<QwenRun>("POST", "/ask", { question }),
  );
  const add = useAct((job: QwenJob) =>
    send<AddResult>("POST", "/openings", {
      url: job.url,
      title: job.title,
      ...(job.employer ? { employer: job.employer } : {}),
      ...(job.location ? { location: job.location } : {}),
    }),
  );
  return (
    <details open={Boolean(run)}>
      <summary>Ask Qwen to look</summary>
      <form
        className="ja-form"
        onSubmit={(event) => {
          event.preventDefault();
          const question = String(
            new FormData(event.currentTarget).get("question"),
          ).trim();
          if (question) ask.mutate(question);
        }}
      >
        <label>
          What should it find?
          <textarea
            name="question"
            required
            maxLength={1000}
            rows={2}
            placeholder="Software internships at Postman in India"
          />
        </label>
        <p className="small soft">
          Qwen runs on this laptop and opens public pages only when it needs
          them. Leave out private details.
        </p>
        <div>
          <button type="submit" className="main" disabled={working}>
            {working ? "Qwen is working" : "Ask"}
          </button>
        </div>
      </form>
      {run ? (
        <div
          className="ja-stack"
          style={{ marginTop: "1.5rem" }}
          aria-live="polite"
        >
          <h3>{run.question}</h3>
          {run.steps.length > 0 ? (
            <ol className="small soft">
              {run.steps.map((step) => (
                <li key={`${step.tool} ${step.input}`}>
                  {STEP[step.tool] ?? step.tool}
                  {stepTarget(step.input)}
                  {step.ok || working ? "" : ". This did not work"}
                </li>
              ))}
            </ol>
          ) : null}
          {run.error ? <p className="hot">{run.error}</p> : null}
          {run.answer ? (
            <>
              {run.steps.some((step) => step.ok) ? null : (
                <p className="ja-note">
                  {run.web
                    ? "Qwen did not open any page for this."
                    : "The web crawler is not installed, so Qwen could not open any page."}{" "}
                  Check it yourself.
                </p>
              )}
              <p>{run.answer.answer}</p>
              <ul className="ja-list">
                {run.answer.jobs.map((job) => (
                  <li key={job.url} className="ja-item">
                    <div>
                      <h3>
                        <a href={job.url} target="_blank" rel="noreferrer">
                          {job.title}
                        </a>
                      </h3>
                      <p className="small">
                        {job.employer || "Employer not stated"},{" "}
                        {job.location || "place not stated"}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={add.isPending}
                      onClick={() =>
                        add.mutate(job, {
                          onSuccess: (result) => {
                            if (result.id) navigate(`/openings/${result.id}`);
                            else
                              toast.message(
                                "This page needs its details pasted. Use “Add a job from a link”.",
                              );
                          },
                        })
                      }
                    >
                      Add
                    </button>
                  </li>
                ))}
              </ul>
              {run.answer.links.length > 0 ? (
                <p className="small">
                  Links it saw:{" "}
                  {run.answer.links.map((link) => (
                    <a
                      key={link}
                      href={link}
                      target="_blank"
                      rel="noreferrer"
                      style={{ marginRight: "0.75rem" }}
                    >
                      {new URL(link).hostname}
                    </a>
                  ))}
                </p>
              ) : null}
              <p className="small soft">
                Qwen wrote this from public pages, which can be old or wrong.
                Open the links before you rely on it.
              </p>
              {run.answer.dropped ? (
                <p className="small soft">
                  {plural(run.answer.dropped, "item")} left out because no page
                  showed it.
                </p>
              ) : null}
            </>
          ) : null}
        </div>
      ) : null}
    </details>
  );
}

export function OpeningsPage() {
  const [params, setParams] = useSearchParams();
  const view = params.get("view") ?? "possible";
  const q = params.get("q") ?? "";
  const pay = params.get("pay") ?? "";
  const min = params.get("min") ?? "";
  const unstated = params.get("unstated") ?? "";
  // Yearly pay is typed in lakhs, the way job posts write it.
  const least = (Number(min) || 0) * (pay === "ctc" ? 100_000 : 1);
  const query = useAgent<{
    total: number;
    items: EvaluatedOpening[];
    unstated: number;
    hidden: number;
  }>(
    `/openings?${new URLSearchParams({
      view,
      q,
      ...(pay ? { pay, min: String(least), unstated } : {}),
    })}`,
  );
  const update = (next: Record<string, string>) =>
    setParams(
      Object.fromEntries(
        Object.entries({ view, q, pay, min, unstated, ...next }).filter(
          ([, value]) => value,
        ),
      ),
      { replace: true },
    );
  const noPay = `${plural(query.data?.unstated ?? 0, "opening")} ${
    query.data?.unstated === 1 ? "states" : "state"
  } no ${pay === "ctc" ? "yearly pay" : "monthly stipend"} in rupees`;
  return (
    <>
      <Head title="Openings" art="look">
        Every job in India or remote that the app has found, including the ones
        it excluded.
      </Head>
      <div className="ja-stack">
        <AskQwen />
        <AddJob />
        <label>
          Search by title, employer or place
          <input
            type="search"
            defaultValue={q}
            onChange={(event) => update({ q: event.target.value })}
          />
        </label>
        <div className="ja-row">
          <label>
            Pay
            <select
              value={pay}
              onChange={(event) =>
                update({ pay: event.target.value, min: "", unstated: "" })
              }
            >
              <option value="">Any pay</option>
              <option value="stipend">Monthly stipend</option>
              <option value="ctc">Yearly pay</option>
            </select>
          </label>
          {pay ? (
            <label key={pay}>
              {pay === "ctc"
                ? "At least, in lakh rupees a year"
                : "At least, in rupees a month"}
              <input
                type="number"
                min={0}
                step="any"
                inputMode="decimal"
                placeholder={pay === "ctc" ? "12" : "25000"}
                defaultValue={min}
                onChange={(event) => update({ min: event.target.value })}
              />
            </label>
          ) : null}
        </div>
        {pay ? (
          <label className="check">
            <input
              type="checkbox"
              checked={unstated === "1"}
              onChange={(event) =>
                update({ unstated: event.target.checked ? "1" : "" })
              }
            />
            Also show jobs that do not state this pay
          </label>
        ) : null}
        {/* biome-ignore lint/a11y/useSemanticElements: a fieldset would add an unwanted border and legend. */}
        <div className="ja-tabs" role="group" aria-label="Show">
          {VIEWS.map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={view === value}
              onClick={() => update({ view: value })}
            >
              {label}
            </button>
          ))}
        </div>
        {!query.data ? (
          <Loading query={query} />
        ) : query.data.items.length === 0 ? (
          <Empty art="ask" title="Nothing here yet">
            {pay && query.data.unstated > 0
              ? `No job here states pay that high. ${noPay}.`
              : pay
                ? "No job here states pay that high. Try a lower amount."
                : q
                  ? "No opening matches this search. Try fewer words."
                  : "Jobs appear here after employers are checked or you decide on them."}
          </Empty>
        ) : (
          <>
            <p className="soft">
              {plural(query.data.total, "opening")}
              {query.data.total > query.data.items.length
                ? `. Showing the first ${query.data.items.length}.`
                : ""}
            </p>
            {pay && query.data.unstated > 0 ? (
              <p className="small soft">
                {noPay}. {unstated ? "They are shown too." : "Left out."}
              </p>
            ) : null}
            <ul className="ja-list">
              {query.data.items.map((item) => (
                <Row key={item.opening.id} item={item} />
              ))}
            </ul>
          </>
        )}
        {query.data?.hidden ? (
          <p className="small soft">
            Jobs from {plural(query.data.hidden, "company", "companies")} you
            hid are left out. <Link to="/sources#hidden">See them</Link>
          </p>
        ) : null}
      </div>
    </>
  );
}

function Row({ item }: { item: EvaluatedOpening }) {
  const { opening } = item;
  const excluded = item.checks.find((check) => check.state === "excluded");
  return (
    <li className="ja-item marked opens">
      <Mark name={opening.employer} />
      <div>
        <h3>
          <Link to={`/openings/${opening.id}`}>{opening.title}</Link>
        </h3>
        <p className="small">
          {opening.employer}, {opening.location || "place not stated"}
          {payLine(item) ? `. ${payLine(item)}` : ""}
        </p>
        <p className="small soft">
          {excluded ? excluded.detail : (item.why[0] ?? item.nextAction)}
        </p>
        {item.ghost ? (
          <p className="small ja-ghost">May be a ghost job. {item.ghost}</p>
        ) : null}
      </div>
      <div className="small ja-end">
        <span className="ja-state">{BAND[item.fit.band]}</span>
        <br />
        <span className="soft">
          {opening.state === "closed"
            ? `Closed ${day(opening.closedAt)}`
            : opening.postedAt
              ? `Posted ${day(opening.postedAt)}`
              : `Seen ${day(opening.firstSeenAt)}`}
        </span>
      </div>
    </li>
  );
}
