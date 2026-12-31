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
