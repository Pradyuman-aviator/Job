import type {
  IntentDefinition,
  PendingQuestion,
  SavedAnswer,
} from "@shared/agent-types";
import { type FormEvent, useState } from "react";
import { send, useAct, useAgent } from "./api";
import { day, Empty, Head, Loading, plural } from "./parts";

