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

