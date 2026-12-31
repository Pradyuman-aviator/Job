import type {
  IntentDefinition,
  PendingQuestion,
  SavedAnswer,
} from "@shared/agent-types";
import { type FormEvent, useState } from "react";
import { send, useAct, useAgent } from "./api";
import { day, Empty, Head, Loading, plural } from "./parts";

type Data = {
  pending: PendingQuestion[];
  answers: SavedAnswer[];
  intents: IntentDefinition[];
};

function Field({
  unit,
  value,
  id,
}: {
  unit: IntentDefinition["unit"];
  value?: string;
  id: string;
}) {
  const common = { id, name: "value", required: true, defaultValue: value };
  if (unit === "yes_no")
    return (
      <select {...common}>
        <option value="">Choose</option>
        <option value="yes">Yes</option>
        <option value="no">No</option>
      </select>
    );
