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

/** "2027-06" reads as June 2027. */
const longDate = (value: string) =>
  new Date(value).toLocaleDateString("en-IN", {
    day: value.length > 7 ? "numeric" : undefined,
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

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

export function QuestionsPage() {
  const query = useAgent<Data>("/questions");
  if (!query.data) return <Loading query={query} />;
  const { pending, answers, intents } = query.data;
  const byId = new Map(intents.map((item) => [item.id, item]));
  return (
    <>
      <Head title="Questions" art="ask">
        Answer once and it is used wherever a form asks the same thing. Unknown
        answers stay unknown.
      </Head>
      {pending.length === 0 ? (
        <Empty art="stamp" title="No open questions">
          New ones appear when a job you pursue asks something you have not
          answered.
        </Empty>
      ) : (
        <ul className="ja-list">
          {pending.map((item) => (
            <li key={`${item.intent}|${item.context}`} className="ja-stack">
              <AnswerForm {...item} value={item.staleValue ?? undefined} />
              {item.staleValue ? (
                <p className="small">
                  Your last answer was “{item.staleValue}”. Is it still right?
                </p>
              ) : null}
              {item.affects.length > 0 ? (
                <details className="small">
                  <summary>
                    Settles {plural(item.affects.length, "job")}
                  </summary>
                  <ul>
                    {item.affects.slice(0, 12).map((job) => (
                      <li key={job.id}>
                        {job.title}, {job.employer}
                      </li>
                    ))}
                  </ul>
                  {item.wordings.slice(0, 3).map((words) => (
                    <blockquote key={words}>“{words}”</blockquote>
                  ))}
                </details>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <section>
        <h2>Saved answers</h2>
        <AddAnswer intents={intents} answers={answers} />
        {answers.length > 0 ? (
          <ul className="ja-list" style={{ marginTop: "1rem" }}>
            {answers.map((item) => (
              <Saved
                key={`${item.intent}|${item.context}`}
                item={item}
                definition={byId.get(item.intent)}
              />
            ))}
          </ul>
        ) : null}
      </section>
    </>
  );
}

function AddAnswer({
  intents,
  answers,
}: {
  intents: IntentDefinition[];
  answers: SavedAnswer[];
}) {
  const [chosen, setChosen] = useState("");
  const PER_JOB = new Set([
    "location_ok",
    "work_auth",
    "sponsorship",
    "relatives",
    "worked_before",
    "expected_ctc",
    "expected_stipend",
  ]);
  const open = intents.filter(
    (item) =>
      !PER_JOB.has(item.id) &&
      !answers.some((saved) => saved.intent === item.id),
  );
  const definition = open.find((item) => item.id === chosen);
  if (open.length === 0) return null;
  return (
    <details>
      <summary>Save an answer ahead of time</summary>
      <div className="ja-form">
        <label>
          Question
          <select
            value={chosen}
            onChange={(event) => setChosen(event.target.value)}
          >
            <option value="">Choose a question</option>
            {open.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
        {definition ? (
          <AnswerForm
            key={chosen}
            intent={definition.id}
            context=""
            unit={definition.unit}
            label={definition.label}
            help={definition.help}
            done={() => setChosen("")}
          />
        ) : null}
      </div>
    </details>
  );
}

function Saved({
  item,
  definition,
}: {
  item: SavedAnswer;
  definition?: IntentDefinition;
}) {
  const [editing, setEditing] = useState(false);
  const remove = useAct(
    () =>
      send("DELETE", "/answers", {
        intent: item.intent,
        context: item.context,
      }),
    "Answer deleted",
  );
  if (editing && definition)
    return (
      <li>
        <AnswerForm
          intent={item.intent}
          context={item.context}
          unit={definition.unit}
          value={item.value}
          label={definition.label}
          help={definition.help}
          done={() => setEditing(false)}
        />
      </li>
    );
  return (
    <li className="ja-item">
      <div>
        <p className="small soft">
          {definition?.label ?? item.intent}
          {item.context ? ` (${item.context})` : ""}
        </p>
        <h3>
          {item.unit === "month" || item.unit === "date"
            ? longDate(item.value)
            : item.value}
          {UNIT[item.unit] ? ` ${UNIT[item.unit]?.toLowerCase()}` : ""}
        </h3>
        <p className="small soft">
          Approved {day(item.approvedAt)}
          {item.expiresAt ? `. Asked again after ${day(item.expiresAt)}` : ""}
        </p>
      </div>
      <div className="ja-actions">
        <button type="button" onClick={() => setEditing(true)}>
          Change
        </button>
        <button type="button" className="plain" onClick={() => remove.mutate()}>
          Delete
        </button>
      </div>
    </li>
  );
}
