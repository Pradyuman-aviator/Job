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
