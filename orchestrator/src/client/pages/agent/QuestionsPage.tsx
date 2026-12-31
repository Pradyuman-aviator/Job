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
  if (unit === "month")
    return <input {...common} type="month" placeholder="2028-05" />;
  if (unit === "date") return <input {...common} type="date" />;
  const number = ["inr_per_month", "inr_per_year", "days", "number"].includes(
    unit,
  );
  return (
    <input {...common} type="text" inputMode={number ? "numeric" : undefined} />
  );
}

const UNIT: Partial<Record<IntentDefinition["unit"], string>> = {
  inr_per_month: "Rupees a month",
  inr_per_year: "Rupees a year",
  days: "Days",
};

function AnswerForm({
  intent,
  context,
  unit,
  value,
  label,
  help,
  done,
}: {
  intent: string;
  context: string;
  unit: IntentDefinition["unit"];
  value?: string;
  label: string;
  help: string;
  done?: () => void;
}) {
  const save = useAct(
    (next: string) => send("PUT", "/answers", { intent, context, value: next }),
    "Answer saved",
  );
  const id = `answer-${intent}-${context.replace(/\W+/g, "-")}`;
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    save.mutate(String(new FormData(event.currentTarget).get("value") ?? ""), {
      onSuccess: done,
    });
  };
  return (
    <form className="ja-form" onSubmit={submit}>
      <div>
        <h3>
          <label htmlFor={id}>
            {label}
            {context ? ` (${context})` : ""}
          </label>
        </h3>
        <p className="small soft">
          {help}
          {UNIT[unit] ? ` ${UNIT[unit]}.` : ""}
        </p>
      </div>
      <div className="ja-row">
        <div style={{ flex: "1 1 14rem" }}>
          <Field unit={unit} value={value} id={id} />
        </div>
        <button type="submit" className="main" disabled={save.isPending}>
          Save answer
        </button>
      </div>
    </form>
  );
}

