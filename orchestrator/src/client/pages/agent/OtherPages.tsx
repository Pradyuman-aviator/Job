import type {
  AgentRules,
  AgentSource,
  CoachState,
  Contact,
  HiddenEmployer,
  InboxItem,
  QwenParts,
  QwenWork,
  RuleChange,
  Submission,
} from "@shared/agent-types";
import { type FormEvent, useState } from "react";
import { Link } from "react-router-dom";
import { send, useAct, useAgent } from "./api";
import {
  ago,
  clock,
  day,
  Empty,
  FilePick,
  Head,
  Loading,
  plural,
  until,
  useHide,
} from "./parts";

const read = (event: FormEvent<HTMLFormElement>) =>
  Object.fromEntries(
    [...new FormData(event.currentTarget)].map(([key, value]) => [
      key,
      String(value).trim(),
    ]),
  );

/* Applications */

const STATES: Array<[Submission["state"], string]> = [
  ["uncertain", "Not sure they went through"],
  ["preparing", "Preparing"],
  ["submitted", "Sent"],
  ["confirmed", "Confirmed by the employer"],
];

export function ApplicationsPage() {
  const query = useAgent<Submission[]>("/submissions");
  if (!query.data) return <Loading query={query} />;
  const list = query.data;
  return (
    <>
      <Head title="Applications" art="stamp">
        What you sent, and what still needs checking.
      </Head>
      {list.length === 0 ? (
        <Empty
          art="letter"
          title="Nothing sent yet"
          action={
            <Link className="btn main" to="/">
              Go to today's list
            </Link>
          }
        >
          When you open an employer's form, it is recorded here so you never
          apply twice by accident.
        </Empty>
      ) : null}
      {STATES.map(([state, label]) => {
        const some = list.filter((item) => item.state === state);
        return some.length > 0 ? (
          <section key={state}>
            <h2>{label}</h2>
            <ul className="ja-list">
              {some.map((item) => (
                <li key={item.id} className="ja-item">
                  <div>
                    <h3>
                      <Link to={`/openings/${item.openingId}`}>
                        {item.title}
                      </Link>
                    </h3>
                    <p className="small">
                      {item.employer}, {item.location || "place not stated"}
                    </p>
                  </div>
                  <span className="soft small">{day(item.at)}</span>
                </li>
              ))}
            </ul>
          </section>
        ) : null;
      })}
    </>
  );
}

/* Inbox */

const KIND: Record<InboxItem["kind"], string> = {
  assessment: "Assessment",
  interview: "Interview",
  offer: "Offer",
  rejection: "Rejection",
  receipt: "Receipt",
  other: "Other",
};

export function InboxPage() {
  const query = useAgent<InboxItem[]>("/inbox");
  const change = useAct(
    (input: { id: string; body: Record<string, unknown> }) =>
      send("PATCH", `/inbox/${input.id}`, input.body),
  );
  const add = useAct(
    (body: Record<string, string>) => send("POST", "/inbox", body),
    "Email added",
  );
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const { subject, body, receivedAt } = read(event);
    add.mutate(
      {
        subject,
        body,
        ...(receivedAt
          ? { receivedAt: new Date(receivedAt).toISOString() }
          : {}),
      },
      { onSuccess: () => form.reset() },
    );
  };
  if (!query.data) return <Loading query={query} />;
  return (
    <>
      <Head title="Inbox" art="letter">
        Job emails with their deadlines. Connect Gmail in{" "}
        <Link to="/tracking-inbox">the JobOps inbox</Link>, or paste one here.
      </Head>
      <details open={query.data.length === 0}>
        <summary>Paste an email</summary>
        <form className="ja-form" onSubmit={submit}>
          <div className="ja-row">
            <label>
              Subject
              <input name="subject" required />
            </label>
            <label>
              Arrived at
              <input name="receivedAt" type="datetime-local" />
            </label>
          </div>
          <label>
            Text
            <textarea name="body" required />
          </label>
          <p className="small soft">
            Leave the time empty if it arrived just now. “Expires in 3 hours” is
            counted from it.
          </p>
          <div>
            <button type="submit" className="main" disabled={add.isPending}>
              Add email
            </button>
          </div>
        </form>
      </details>
      {query.data.length === 0 ? (
        <Empty art="letter" title="No job emails yet">
          Assessments, interviews and replies show up here, soonest deadline
          first.
        </Empty>
      ) : (
        <ul className="ja-list" style={{ marginTop: "1.2rem" }}>
          {query.data.map((mail) => (
            <li
              key={mail.id}
              className="ja-stack"
              style={{ opacity: mail.done ? 0.6 : 1, gap: "0.4rem" }}
            >
              <div className="ja-item">
                <h3>{mail.subject}</h3>
                <span className="ja-state">{KIND[mail.kind]}</span>
              </div>
              {mail.dueAt ? (
                <p>
                  <span className="hot">
                    {mail.done ? "" : `${until(mail.dueAt)}. `}Due{" "}
                    {clock(mail.dueAt)} IST
                  </span>{" "}
                  <span className="small soft">Time zone: {mail.dueZone}.</span>
                </p>
              ) : null}
              {mail.dueText ? (
                <blockquote className="small">“{mail.dueText}”</blockquote>
              ) : null}
              {mail.openingId ? (
                <p className="small">
                  <Link to={`/openings/${mail.openingId}`}>Open the job</Link>
                </p>
              ) : null}
              {mail.candidates.length > 0 ? (
                <div>
                  <p className="small">Which application is this about?</p>
                  <div className="ja-actions">
                    {mail.candidates.map((job) => (
                      <button
                        key={job.id}
                        type="button"
                        onClick={() =>
                          change.mutate({
                            id: mail.id,
                            body: { openingId: job.id },
                          })
                        }
                      >
                        {job.title}, {job.location || "place not stated"}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
              <details className="small">
                <summary>Read it</summary>
                <p className="ja-post">{mail.body}</p>
              </details>
              <div>
                <button
                  type="button"
                  onClick={() =>
                    change.mutate({ id: mail.id, body: { done: !mail.done } })
                  }
                >
                  {mail.done ? "Mark as open" : "Mark as handled"}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/* People */

export function PeoplePage() {
  const query = useAgent<Contact[]>("/people");
  const load = useAct(
    async (file: File) =>
      send<{ added: number; rows: number }>("POST", "/people/import", {
        text: await file.text(),
      }),
    (result) => `${plural(result.added, "person", "people")} added`,
  );
  const add = useAct(
    (body: Record<string, string>) => send("POST", "/people", body),
    "Person added",
  );
  const messaged = useAct(
    (id: string) => send("POST", `/people/${id}/messaged`),
    "Noted",
  );
  const remove = useAct(
    (id: string) => send("DELETE", `/people/${id}`),
    "Removed",
  );
  const [filter, setFilter] = useState("");
  if (!query.data) return <Loading query={query} />;
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const { name, company, role } = read(event);
    add.mutate({ name, company, role }, { onSuccess: () => form.reset() });
  };
  const today = new Date().toISOString().slice(0, 10);
  const words = filter.toLowerCase();
  const people = query.data.filter((person) =>
    `${person.name} ${person.company} ${person.role}`
      .toLowerCase()
      .includes(words),
  );
  return (
    <>
      <Head title="People" art="line">
        People you already know at employers with openings. The app drafts
        messages and never sends one.
      </Head>
      <details open={query.data.length === 0}>
        <summary>Add people</summary>
        <div className="ja-form">
          <FilePick
            title="Choose Connections.csv"
            hint="or drop it here. In LinkedIn, open Settings, Data privacy, Get a copy of your data, and choose Connections. Email addresses in the file are not stored."
            accept=".csv"
            busy={load.isPending ? "Reading your connections" : null}
            onFile={(file) => load.mutate(file)}
          />
          <form className="ja-row" onSubmit={submit}>
            <label>
              Name
              <input name="name" required />
            </label>
            <label>
              Company
              <input name="company" required />
            </label>
            <label>
              Role
              <input name="role" />
            </label>
            <button type="submit">Add person</button>
          </form>
        </div>
      </details>
      {query.data.length === 0 ? (
        <Empty art="line" title="Someone you know may work there">
          Import your connections and each job shows who you could ask.
        </Empty>
      ) : (
        <div className="ja-stack" style={{ marginTop: "1.2rem" }}>
          <label>
            Find a person or company
            <input
              type="search"
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
            />
          </label>
          <ul className="ja-list">
            {people.slice(0, 100).map((person) => (
              <li key={person.id} className="ja-item">
                <div>
                  <h3>
                    {person.url ? (
                      <a href={person.url} target="_blank" rel="noreferrer">
                        {person.name}
                      </a>
                    ) : (
                      person.name
                    )}
                  </h3>
                  <p className="small">
                    {person.role ? `${person.role}, ` : ""}
                    {person.company}
                  </p>
                  {person.followUpOn ? (
                    <p
                      className={`small ${person.followUpOn <= today ? "hot" : "soft"}`}
                    >
                      Follow up once on {day(person.followUpOn)}
                    </p>
                  ) : person.lastContactAt ? (
                    <p className="small soft">
                      Messaged {day(person.lastContactAt)}
                    </p>
                  ) : null}
                </div>
                <div className="ja-actions">
                  <button
                    type="button"
                    onClick={() => messaged.mutate(person.id)}
                  >
                    I messaged them
                  </button>
                  <button
                    type="button"
                    className="plain"
                    onClick={() => remove.mutate(person.id)}
                  >
                    Remove
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}

/* Coach */

export function CoachPage() {
  const query = useAgent<CoachState>("/coach");
  const rules = useAgent<AgentRules>("/rules");
  const save = useAct(
    (body: unknown) => send("PUT", "/coach/plan", body),
    "Plan saved",
  );
  const practice = useAct(
    () => send("POST", "/coach/practice"),
    "Practice counted",
  );
  const toggle = useAct((coachOn: boolean) =>
    send("PUT", "/rules", { coachOn }),
  );
  if (!query.data || !rules.data)
    return <Loading query={query.data ? rules : query} />;
  if (!rules.data.coachOn)
    return (
      <>
        <Head title="Coach" art="coach">
          The Coach is off. Nothing else depends on it.
        </Head>
        <button
          type="button"
          className="main"
          onClick={() => toggle.mutate(true)}
        >
          Turn on the Coach
        </button>
      </>
    );
  const coach = query.data;
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const { what, when, where, ifThen, ...goals } = read(event);
    save.mutate({
      plan: { what, when, where, ifThen },
      goals: Object.fromEntries(
        Object.entries(goals).map(([key, value]) => [key, Number(value)]),
      ),
    });
  };
  const minutes = coach.results.reviewMinutes;
  return (
    <>
      <Head
        title="Coach"
        art="coach"
        action={
          <button
            type="button"
            className="plain"
            onClick={() => toggle.mutate(false)}
          >
            Turn off
          </button>
        }
      >
        Counts what you control. Replies depend on employers, so they are not
        scored.
      </Head>
      <div className="ja-two">
        <div>
          {coach.rejections > 0 ? (
            <section className="ja-note">
              <h2>{plural(coach.rejections, "rejection")} this week</h2>
              <p>
                That is one employer's choice for one role. It does not measure
                you. Note one thing to change if there is one, then do the next
                small action.
              </p>
            </section>
          ) : null}
          <section>
            <h2>This week</h2>
            <ul className="ja-stack">
              {coach.actions.map((action) => (
                <li key={action.label}>
                  {action.label}: {action.done} of {action.goal}
                  <div className="ja-meter" aria-hidden="true">
                    <span
                      style={{
                        width: `${action.goal ? Math.min(100, (action.done / action.goal) * 100) : 0}%`,
                      }}
                    />
                  </div>
                </li>
              ))}
            </ul>
            <button
              type="button"
              style={{ marginTop: "1rem" }}
              onClick={() => practice.mutate()}
            >
              I practised for 20 minutes
            </button>
          </section>
          <section>
            <h2>Your plan</h2>
            <p className="soft">
              A fixed time and place makes starting easier.
            </p>
            <form
              className="ja-form"
              onSubmit={submit}
              style={{ marginTop: "0.8rem" }}
            >
              <label>
                What will you do?
                <input
                  name="what"
                  required
                  defaultValue={coach.plan?.what ?? "Review today's list"}
                />
              </label>
              <div className="ja-row">
                <label>
                  When?
                  <input
                    name="when"
                    required
                    defaultValue={coach.plan?.when}
                    placeholder="After dinner, 9 pm"
                  />
                </label>
                <label>
                  Where?
                  <input
                    name="where"
                    required
                    defaultValue={coach.plan?.where}
                    placeholder="Hostel desk"
                  />
                </label>
              </div>
              <label>
                If something gets in the way, then what?
                <input
                  name="ifThen"
                  required
                  defaultValue={coach.plan?.ifThen}
                  placeholder="If I have a test, then I do 5 minutes only"
                />
              </label>
              <div className="ja-row">
                {(
                  [
                    ["applications", "Applications a week"],
                    ["messages", "Messages a week"],
                    ["practice", "Practice sessions a week"],
                  ] as const
                ).map(([name, label]) => (
                  <label key={name}>
                    {label}
                    <input
                      name={name}
                      type="number"
                      min={0}
                      max={50}
                      required
                      defaultValue={coach.goals[name]}
                    />
                  </label>
                ))}
              </div>
              <div>
                <button
                  type="submit"
                  className="main"
                  disabled={save.isPending}
                >
                  Save plan
                </button>
              </div>
            </form>
          </section>
        </div>
        <aside className="ja-side">
          <section>
            <h2>Skills jobs ask for</h2>
            {coach.gaps.length === 0 ? (
              <p className="small soft">Shown after the first check.</p>
            ) : (
              <ul>
                {coach.gaps.map((gap) => (
                  <li key={gap.skill}>
                    {gap.skill}{" "}
                    <span className="soft small">
                      in {plural(gap.jobs, "job")}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <p className="small soft">You have no proof for these yet.</p>
          </section>
          <section>
            <h2>Pay in these postings</h2>
            {coach.pay.length === 0 ? (
              <p className="small soft">None of them state pay in rupees.</p>
            ) : (
              <ul className="ja-stack">
                {coach.pay.map((row) => (
                  <li key={row.label}>
                    {row.label}
                    <br />
                    <strong>
                      {row.low === row.high
                        ? row.low
                        : `${row.low} to ${row.high}`}
                    </strong>{" "}
                    <span className="soft small">
                      middle of {plural(row.jobs, "job")}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section>
            <h2>Is the app helping?</h2>
            <p className="small">
              You chose {coach.results.pursued} of{" "}
              {plural(coach.results.shown, "job")} shown, in{" "}
              {plural(minutes, "minute")} of review.
              {minutes >= 30
                ? ` That is ${(coach.results.pursued / (minutes / 30)).toFixed(1)} per half hour.`
                : ""}
            </p>
          </section>
        </aside>
      </div>
    </>
  );
}

/* Sources and rules */

const HEALTH: Record<AgentSource["health"], string> = {
  never: "Not checked yet",
  ok: "Working",
  failed: "Could not check",
  suspicious: "Suddenly empty",
};

export function SourcesPage() {
  const query = useAgent<AgentSource[]>("/sources");
  const add = useAct(
    (url: string) => send<{ added: number }>("POST", "/sources", { url }),
    (result) => `Now watching. ${plural(result.added, "opening")} found.`,
  );
  const discover = useAct(
    () => send<{ checked: number; added: number }>("POST", "/sources/discover"),
    (result) =>
      `${plural(result.checked, "employer")} looked at, ${result.added} added`,
  );
  const scan = useAct(
    (id: string) => send("POST", `/sources/${id}/scan`),
    "Checked",
  );
  const state = useAct((input: { id: string; state: string }) =>
    send("PATCH", `/sources/${input.id}`, { state: input.state }),
  );
  const [find, setFind] = useState("");
  const [everyone, setEveryone] = useState(false);
  if (!query.data) return <Loading query={query} />;
  const troubled = (source: AgentSource) =>
    ["failed", "suspicious"].includes(source.health);
  const list = [...query.data].sort(
    (a, b) =>
      Number(troubled(b)) - Number(troubled(a)) || b.openings - a.openings,
  );
  const words = find.trim().toLowerCase();
  const named = list.filter((source) =>
    source.label.toLowerCase().includes(words),
  );
  // Employers with a problem come first and are never folded away.
  const FIRST = Math.max(12, list.filter(troubled).length);
  const shown = everyone || words ? named : named.slice(0, FIRST);
  return (
    <>
      <Head
        title="Sources and rules"
        art="signs"
        action={
          <button
            type="button"
            disabled={discover.isPending}
            onClick={() => discover.mutate()}
          >
            {discover.isPending
              ? "Looking for employers"
              : "Find new employers"}
          </button>
        }
      >
        {plural(query.data.length, "employer")} watched. A page that fails is
        shown as failed, never as “no jobs”.
      </Head>
      <RulesForm />
      <HiddenCompanies />
      <QwenPanel />
      <section>
        <h2>Employers</h2>
        <form
          className="ja-row"
          style={{ marginBottom: "1rem" }}
          onSubmit={(event) => {
            event.preventDefault();
            const form = event.currentTarget;
            add.mutate(read(event).url, { onSuccess: () => form.reset() });
          }}
        >
          <label>
            Watch an employer
            <input
              name="url"
              type="url"
              required
              placeholder="https://jobs.lever.co/company"
            />
          </label>
          <button type="submit" disabled={add.isPending}>
            Watch
          </button>
        </form>
        <label style={{ maxWidth: "24rem", margin: "1rem 0" }}>
          Find one of your {plural(list.length, "employer")}
          <input
            type="search"
            value={find}
            onChange={(event) => setFind(event.target.value)}
          />
        </label>
        {shown.length === 0 ? <p>No employer by that name.</p> : null}
        <ul className="ja-list" hidden={shown.length === 0}>
          {shown.map((source) => (
            <li key={source.id} className="ja-item">
              <div>
                <h3>{source.label}</h3>
                <p className="small">
                  <span className={`ja-state ${source.health}`}>
                    {source.state === "paused"
                      ? "Paused"
                      : HEALTH[source.health]}
                  </span>
                  {source.lastSuccessAt
                    ? `. ${plural(source.openings, "opening")} in India or remote, of ${source.lastCount ?? 0} listed. Read ${ago(source.lastSuccessAt).toLowerCase()}`
                    : ""}
                </p>
                {source.lastError ? (
                  <p className="small hot">{source.lastError}</p>
                ) : null}
                {source.addedVia !== "seed" && source.addedVia !== "you" ? (
                  <p className="small soft">Found through {source.addedVia}</p>
                ) : null}
              </div>
              <div className="ja-actions">
                {troubled(source) ? (
                  <button
                    type="button"
                    disabled={scan.isPending}
                    onClick={() => scan.mutate(source.id)}
                  >
                    Check again
                  </button>
                ) : null}
                <button
                  type="button"
                  className="plain"
                  aria-label={`${source.state === "paused" ? "Resume" : "Pause"} ${source.label}`}
                  onClick={() =>
                    state.mutate({
                      id: source.id,
                      state: source.state === "paused" ? "watching" : "paused",
                    })
                  }
                >
                  {source.state === "paused" ? "Resume" : "Pause"}
                </button>
              </div>
            </li>
          ))}
        </ul>
        {!words && list.length > FIRST ? (
          <button
            type="button"
            style={{ marginTop: "1rem" }}
            onClick={() => setEveryone(!everyone)}
          >
            {everyone ? "Show fewer" : `Show all ${list.length} employers`}
          </button>
        ) : null}
      </section>
    </>
  );
}

function HiddenCompanies() {
  const query = useAgent<HiddenEmployer[]>("/hidden");
  const act = useHide();
  if (!query.data) return null;
  return (
    <section id="hidden">
      <h2>Companies you never want to see</h2>
      <p className="soft">
        Their jobs are left out of every list. A job you are already pursuing
        stays.
      </p>
      <form
        className="ja-row"
        style={{ margin: "1rem 0" }}
        onSubmit={(event) => {
          event.preventDefault();
          const form = event.currentTarget;
          act.mutate(
            { employer: read(event).employer, hidden: true },
            { onSuccess: () => form.reset() },
          );
        }}
      >
        <label>
          Company name
          <input name="employer" required maxLength={200} />
        </label>
        <button type="submit" disabled={act.isPending}>
          Never show
        </button>
      </form>
      {query.data.length > 0 ? (
        <ul className="ja-list">
          {query.data.map((item) => (
            <li key={item.name} className="ja-item">
              <div>
                <h3>{item.name}</h3>
                <p className="small soft">Hidden {day(item.at)}</p>
              </div>
              <button
                type="button"
                aria-label={`Show ${item.name} again`}
                disabled={act.isPending}
                onClick={() =>
                  act.mutate({ employer: item.name, hidden: false })
                }
              >
                Show again
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

const PARTS: Array<[keyof QwenParts, string]> = [
  ["search", "Look for jobs on company sites that have no job feed"],
  ["read", "Read postings the rules could not settle"],
  ["match", "Match oddly worded form questions to your saved answers"],
  ["check", "Check a filled form before you submit it"],
];
const LOOKED = { found: "Jobs found", none: "No match", failed: "Not read" };

function QwenPanel() {
  const query = useAgent<{
    parts: QwenParts;
    work: QwenWork;
    model: string;
    reader: string;
  }>("/qwen", 5_000);
  const save = useAct(
    (parts: QwenParts) => send("PUT", "/qwen", parts),
    "Saved",
  );
  const start = useAct(() => send("POST", "/qwen/run"), "Qwen has started");
  if (!query.data) return <Loading query={query} />;
  const { parts, work, model, reader } = query.data;
  return (
    <section id="qwen">
      <h2>Where Qwen helps</h2>
      <div className="ja-form">
        <p className="soft">
          The app reads feeds, applies clear rules and types your answers by
          itself. Qwen ({model}) runs on this laptop and gets only what the
          rules cannot settle. It never hides a job and never submits.
          {reader !== model
            ? ` ${reader}, a version trained for this, reads the postings.`
            : null}
        </p>
        {PARTS.map(([key, label]) => (
          <label key={key} className="check">
            <input
              type="checkbox"
              checked={parts[key]}
              disabled={save.isPending}
              onChange={(event) =>
                save.mutate({ ...parts, [key]: event.target.checked })
              }
            />
            {label}
          </label>
        ))}
        <div className="ja-actions">
          <button
            type="button"
            disabled={work.running || start.isPending}
            onClick={() => start.mutate()}
          >
            {work.running ? "Qwen is working" : "Run Qwen now"}
          </button>
        </div>
        <p className="small soft" aria-live="polite">
          {work.running
            ? (work.now ?? "Starting")
            : work.finishedAt
              ? `Last run ${ago(work.finishedAt).toLowerCase()}. ${plural(work.read, "posting")} read, ${work.settled} with something the rules missed. ${plural(work.matched, "form question")} matched.`
              : "Has not run yet. It runs after each check for new jobs."}
        </p>
        {work.error ? <p className="small hot">{work.error}</p> : null}
        {work.employers.length > 0 ? (
          <details>
            <summary>Company sites Qwen looked at</summary>
            <ul className="small">
              {work.employers.map((item) => (
                <li key={item.name}>
                  <strong>{item.name}</strong>: {LOOKED[item.result]}.{" "}
                  {item.detail}. {ago(item.at)}
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </div>
    </section>
  );
}

function RulesForm() {
  const query = useAgent<AgentRules>("/rules");
  const [draft, setDraft] = useState<Partial<AgentRules>>({});
  const [change, setChange] = useState<RuleChange | null>(null);
  const preview = useAct((body: Partial<AgentRules>) =>
    send<RuleChange>("POST", "/rules/preview", body),
  );
  const save = useAct(
    (body: Partial<AgentRules>) => send<RuleChange>("PUT", "/rules", body),
    "Rules saved",
  );
  if (!query.data) return <Loading query={query} />;
  const rules = { ...query.data, ...draft };
  const set = (next: Partial<AgentRules>) => {
    const all = { ...draft, ...next };
    setDraft(all);
    preview.mutate(all, { onSuccess: setChange });
  };
  const names = (list: RuleChange["added"]) => (
    <ul className="small">
      {list.slice(0, 15).map((job) => (
        <li key={job.id}>
          <Link to={`/openings/${job.id}`}>{job.title}</Link>, {job.employer}
        </li>
      ))}
    </ul>
  );
  return (
    <section id="rules">
      <h2>Rules</h2>
      <div className="ja-form">
        <div className="ja-row">
          <label>
            Most years of experience a job may ask for
            <select
              value={rules.maxYears}
              onChange={(event) =>
                set({ maxYears: Number(event.target.value) })
              }
            >
              {[0, 1, 2, 3, 4].map((years) => (
                <option key={years} value={years}>
                  {years}
                </option>
              ))}
            </select>
          </label>
          <label>
            Jobs to review a day
            <select
              value={rules.dailyLimit}
              onChange={(event) =>
                set({ dailyLimit: Number(event.target.value) })
              }
            >
              {[3, 5, 8, 10].map((count) => (
                <option key={count} value={count}>
                  {count}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="check">
          <input
            type="checkbox"
            checked={rules.allowSenior}
            onChange={(event) => set({ allowSenior: event.target.checked })}
          />
          Show senior and lead titles
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={rules.includeRemoteUnstated}
            onChange={(event) =>
              set({ includeRemoteUnstated: event.target.checked })
            }
          />
          Show remote jobs that do not say which countries they hire in
        </label>
        {Object.keys(draft).length > 0 && change ? (
          <div className="ja-note" aria-live="polite">
            <p>
              This brings back {plural(change.added.length, "job")} and excludes{" "}
              {plural(change.removed.length, "more job")}.
            </p>
            {change.added.length + change.removed.length > 0 ? (
              <details>
                <summary>See which</summary>
                {change.added.length > 0 ? <h3>Brought back</h3> : null}
                {names(change.added)}
                {change.removed.length > 0 ? <h3>Excluded</h3> : null}
                {names(change.removed)}
              </details>
            ) : null}
            <div className="ja-actions" style={{ marginTop: "0.6rem" }}>
              <button
                type="button"
                className="main"
                disabled={save.isPending}
                onClick={() =>
                  save.mutate(draft, { onSuccess: () => setDraft({}) })
                }
              >
                Save rules
              </button>
              <button type="button" onClick={() => setDraft({})}>
                Keep the old rules
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
