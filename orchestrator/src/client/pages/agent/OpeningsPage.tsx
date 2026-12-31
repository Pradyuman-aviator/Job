import type { EvaluatedOpening, QwenJob, QwenRun } from "@shared/agent-types";
import { type FormEvent, useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { send, useAct, useAgent } from "./api";
import { BAND, day, Empty, Head, Loading, plural } from "./parts";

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

export function OpeningsPage() {
  const [params, setParams] = useSearchParams();
  const view = params.get("view") ?? "possible";
  const q = params.get("q") ?? "";
  const query = useAgent<{ total: number; items: EvaluatedOpening[] }>(
    `/openings?view=${encodeURIComponent(view)}&q=${encodeURIComponent(q)}`,
  );
  const update = (next: Record<string, string>) =>
    setParams({ view, q, ...next }, { replace: true });
  return (
    <>
      <Head title="Openings">
        Every job in India or remote that the app has found, including the ones
        it excluded.
      </Head>
      <div className="ja-stack">
        <AddJob />
        <label>
          Search by title, employer or place
          <input
            type="search"
            defaultValue={q}
            onChange={(event) => update({ q: event.target.value })}
          />
        </label>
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
          <Empty art="look" title="Nothing here yet">
            {q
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
            <ul className="ja-list">
              {query.data.items.map((item) => (
                <Row key={item.opening.id} item={item} />
              ))}
            </ul>
          </>
        )}
      </div>
    </>
  );
}

function Row({ item }: { item: EvaluatedOpening }) {
  const { opening } = item;
  const excluded = item.checks.find((check) => check.state === "excluded");
  return (
    <li className="ja-item">
      <div>
        <h3>
          <Link to={`/openings/${opening.id}`}>{opening.title}</Link>
        </h3>
        <p className="small">
          {opening.employer}, {opening.location || "place not stated"}
        </p>
        <p className="small soft">
          {excluded ? excluded.detail : (item.why[0] ?? item.nextAction)}
        </p>
      </div>
      <div className="small" style={{ textAlign: "right" }}>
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
