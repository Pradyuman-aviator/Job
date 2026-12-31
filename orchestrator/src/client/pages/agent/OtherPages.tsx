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

