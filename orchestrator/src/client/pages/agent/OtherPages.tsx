import type {
  AgentRules,
  AgentSource,
  CoachState,
  Contact,
  InboxItem,
  RuleChange,
  Submission,
} from "@shared/agent-types";
import { type ChangeEvent, type FormEvent, useState } from "react";
import { Link } from "react-router-dom";
import { send, useAct, useAgent } from "./api";
import { ago, clock, day, Empty, Head, Loading, plural, until } from "./parts";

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
      <Head title="Applications">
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
      <Head title="Inbox">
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
    (text: string) =>
      send<{ added: number; rows: number }>("POST", "/people/import", { text }),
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
  const pick = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) load.mutate(await file.text());
    event.target.value = "";
  };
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
