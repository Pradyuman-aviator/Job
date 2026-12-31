import type {
  Contact,
  EvaluatedOpening,
  FormCheck,
  Letter,
  Packet,
  Submission,
} from "@shared/agent-types";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { copy, send, useAct, useAgent } from "./api";
import {
  ago,
  Decide,
  day,
  Facts,
  GhostNote,
  Head,
  HideCompany,
  Loading,
  plural,
  STATE,
  useHide,
} from "./parts";
import { MessageBox, Referrers } from "./Referrals";

type Detail = {
  evaluated: EvaluatedOpening;
  hidden: boolean;
  description: string;
  contacts: Contact[];
  submission: Submission | null;
};

export function OpeningPage() {
  const { id = "" } = useParams();
  const query = useAgent<Detail>(`/openings/${id}`);
  const show = useHide();
  if (!query.data) return <Loading query={query} />;
  const {
    hidden,
    evaluated: item,
    description,
    contacts,
    submission,
  } = query.data;
  const { opening } = item;
  return (
    <>
      <Head title={opening.title} mark={opening.employer} art="look">
        {opening.state === "closed"
          ? `This job closed on ${day(opening.closedAt)}.`
          : opening.state === "unconfirmed"
            ? "The last check did not find this job. Confirm it is open before you spend time on it."
            : `Open when last checked, ${ago(opening.verifiedAt).toLowerCase()}.`}
      </Head>
      <div className="ja-two">
        <div className="ja-stack">
          <div className="ja-sheet">
            <Facts item={item} />
            <GhostNote item={item} />
            {hidden ? (
              <p className="ja-note">
                You hid {opening.employer}.{" "}
                {opening.decision === "pursue"
                  ? "This job stays because you are pursuing it."
                  : "Its jobs are left out of your lists."}{" "}
                <button
                  type="button"
                  className="plain"
                  disabled={show.isPending}
                  onClick={() =>
                    show.mutate({ employer: opening.employer, hidden: false })
                  }
                >
                  Show it again
                </button>
              </p>
            ) : null}
            <div className="ja-foot">
              <Decide item={item} />
              <a
                className="btn"
                href={opening.url}
                target="_blank"
                rel="noreferrer"
              >
                Open the posting
              </a>
              {hidden ? null : <HideCompany employer={opening.employer} />}
            </div>
          </div>
          <section>
            <h2>Can you apply?</h2>
            <ul className="ja-list">
              {item.checks.map((check) => (
                <li key={check.key} className="ja-item">
                  <div>
                    <h3>{check.label}</h3>
                    <p>{check.detail}</p>
                    {check.excerpt ? (
                      <blockquote className="small">
                        “{check.excerpt}”
                      </blockquote>
                    ) : null}
                    {check.needsAnswer ? (
                      <Link to="/questions">Answer this once</Link>
                    ) : check.state === "excluded" ? (
                      <Link to="/sources#rules">Change this rule</Link>
                    ) : null}
                  </div>
                  <span className={`ja-state ${check.state}`}>
                    {STATE[check.state]}
                  </span>
                </li>
              ))}
            </ul>
          </section>
          {opening.decision === "pursue" ? (
            <PacketView id={id} />
          ) : (
            <p className="ja-note">
              Choose Pursue to get matching proof, an answer sheet and a message
              draft for this job.
            </p>
          )}
          <details>
            <summary>Read the full posting</summary>
            <p className="ja-post">
              {description || "The employer's feed gave no text for this job."}
            </p>
          </details>
        </div>
        <aside className="ja-side">
          <SubmissionBox item={item} submission={submission} />
          <section>
            <h2>People you know there</h2>
            {contacts.length === 0 ? (
              <p className="small soft">
                Nobody yet.{" "}
                <Link to="/people">Import your LinkedIn connections</Link> to
                check.
              </p>
            ) : (
              <ul className="ja-stack">
                {contacts.slice(0, 6).map((person) => (
                  <li key={person.id}>
                    {person.url ? (
                      <a href={person.url} target="_blank" rel="noreferrer">
                        {person.name}
                      </a>
                    ) : (
                      person.name
                    )}
                    <br />
                    <span className="small soft">{person.role}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section>
            <h2>Dates</h2>
            <ul className="small">
              <li>Posted: {day(opening.postedAt)}</li>
              <li>First seen here: {day(opening.firstSeenAt)}</li>
              <li>Last checked: {ago(opening.verifiedAt)}</li>
              {opening.changedAt ? (
                <li>
                  Changed: {day(opening.changedAt)}. {opening.changeNote}
                </li>
              ) : null}
              <li>
                Source: {opening.sourceLabel}
                {opening.sourceKind === "jobicy" ||
                opening.sourceKind === "freehire" ? (
                  <>
                    {" "}
                    (
                    <a href={opening.url} target="_blank" rel="noreferrer">
                      listed on{" "}
                      {opening.sourceKind === "jobicy" ? "Jobicy" : "Freehire"}
                    </a>
                    )
                  </>
                ) : null}
              </li>
              {opening.sourceKind === "freehire" ? (
                <li>
                  Not from the employer's own board. Check that the company is
                  real before you send documents, and never pay to apply.
                </li>
              ) : null}
              {opening.requisitionId ? (
                <li>Job ID: {opening.requisitionId}</li>
              ) : null}
            </ul>
          </section>
          {item.siblings.length > 0 ? (
            <section>
              <h2>Same title, other places</h2>
              <ul className="small">
                {item.siblings.map((other) => (
                  <li key={other.id}>
                    <Link to={`/openings/${other.id}`}>
                      {other.location || "Place not stated"}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </aside>
      </div>
    </>
  );
}

const SAID: Record<Submission["state"], string> = {
  preparing: "You are preparing this application.",
  submitted: "Sent. Waiting for the employer to confirm it.",
  confirmed: "The employer confirmed they received it.",
  uncertain:
    "You are not sure it went through. Check your email and the employer's site before trying again.",
};

function SubmissionBox({
  item,
  submission,
}: {
  item: EvaluatedOpening;
  submission: Submission | null;
}) {
  const { id, applyUrl } = item.opening;
  const act = useAct((body: Record<string, unknown>) =>
    send("POST", `/openings/${id}/submission`, body),
  );
  const state = submission?.state;
  const button = (
    label: string,
    body: Record<string, unknown>,
    main = false,
  ) => (
    <button
      type="button"
      className={main ? "main" : undefined}
      disabled={act.isPending}
      onClick={() => act.mutate(body)}
    >
      {label}
    </button>
  );
  return (
    <section className={state === "uncertain" ? "ja-note" : undefined}>
      <h2>Your application</h2>
      <p>
        {state ? SAID[state] : "Not started. You always press Submit yourself."}
      </p>
      {submission?.receipt ? (
        <p className="small soft">Receipt: {submission.receipt}</p>
      ) : null}
      <div className="ja-actions" style={{ marginTop: "0.7rem" }}>
        {!state || state === "preparing" ? (
          <>
            <a
              className="btn main"
              href={applyUrl}
              target="_blank"
              rel="noreferrer"
              onClick={() => {
                if (!state) act.mutate({ state: "preparing" });
              }}
            >
              Open the form
            </a>
            {button("I submitted it", { state: "submitted" })}
            {button("Not sure it went", { state: "uncertain" })}
          </>
        ) : null}
        {state === "submitted"
          ? button("They confirmed it", { state: "confirmed" })
          : null}
        {state === "uncertain" ? (
          <>
            {button("It was received", { state: "confirmed" }, true)}
            {button("Checked, not received", {
              state: "preparing",
              checkedNotReceived: true,
            })}
          </>
        ) : null}
      </div>
    </section>
  );
}

type FillReport = {
  filled: string[];
  left: Array<{ label: string; reason: string }>;
  check?: FormCheck;
};

function PacketView({ id }: { id: string }) {
  const navigate = useNavigate();
  const query = useAgent<Packet>(`/openings/${id}/packet`);
  const [report, setReport] = useState<FillReport | null>(null);
  const fill = useAct(
    () => send<FillReport>("POST", `/openings/${id}/fill`),
    ({ filled }) =>
      filled.length > 0
        ? `Filled ${plural(filled.length, "field")}. Check it, then submit it yourself.`
        : null,
  );
  const recheck = useAct(() =>
    send<FormCheck>("POST", `/openings/${id}/check-form`),
  );
  const studio = useAct(() =>
    send<{ jobId: string }>("POST", `/openings/${id}/studio`),
  );
  const packet = query.data;
  if (!packet) return <Loading query={query} />;
  const ready = packet.sheet.filter((row) => row.status === "ready").length;
  return (
    <>
      <section>
        <h2>Your proof for this job</h2>
        {packet.evidence.length === 0 ? (
          <p className="soft">
            The posting names no skill this app recognises.
          </p>
        ) : (
          <ul className="ja-list">
            {packet.evidence.map((row) => (
              <li key={row.need} className="ja-item">
                <div>
                  <h3>{row.need}</h3>
                  <p className="small">
                    {row.proof
                      ? row.proof.text
                      : "No confirmed proof. Do not claim it."}
                  </p>
                </div>
                <span className="soft small">
                  {row.required ? "Asked for" : "Bonus"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      {packet.resumeEdits.length > 0 ? (
        <section>
          <h2>Resume changes for this job</h2>
          <p className="soft">
            Your existing sentences stay as you wrote them.
          </p>
          <ul className="ja-list">
            {packet.resumeEdits.map((edit) => (
              <li key={edit.change}>
                <strong>{edit.change}.</strong> {edit.because}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <section>
        <button
          type="button"
          disabled={studio.isPending}
          onClick={() =>
            studio.mutate(undefined, {
              onSuccess: ({ jobId }) => navigate(`/job/${jobId}`),
            })
          }
        >
          Tailor the resume in JobOps
        </button>
        <p className="small soft">
          Optional. Tailoring there needs an AI model.
        </p>
      </section>
      <section>
        <h2>Answer sheet</h2>
        <p className="soft">
          {packet.sheetSource}. {ready} of{" "}
          {plural(packet.sheet.length, "answer")} ready.
        </p>
        <ul className="ja-list">
          {packet.sheet.map((row) => (
            <li key={row.question} className="ja-item">
              <div>
                <h3>
                  {row.question.replace(/\*$/, "")}
                  {row.required ? "" : " (optional)"}
                </h3>
                {row.value ? <p>{row.value}</p> : null}
                <p className="small soft">{row.note}</p>
              </div>
              {row.value ? (
                <button
                  type="button"
                  onClick={() => void copy(row.value ?? "", "Answer")}
                >
                  Copy
                </button>
              ) : row.status === "needs_you" && row.intent ? (
                <Link to="/questions">Answer</Link>
              ) : (
                <span className="soft small">You fill this</span>
              )}
            </li>
          ))}
        </ul>
        <div className="ja-actions" style={{ marginTop: "0.8rem" }}>
          <button
            type="button"
            disabled={fill.isPending}
            onClick={() => fill.mutate(undefined, { onSuccess: setReport })}
          >
            {fill.isPending
              ? "Filling the form"
              : "Fill the simple fields for me"}
          </button>
          {report ? (
            <button
              type="button"
              disabled={recheck.isPending}
              onClick={() =>
                recheck.mutate(undefined, {
                  onSuccess: (check) => setReport({ ...report, check }),
                })
              }
            >
              {recheck.isPending ? "Checking the form" : "Check the form again"}
            </button>
          ) : null}
        </div>
        <p className="small soft">
          Opens a separate Chrome window. It stops before Submit, and leaves
          CAPTCHAs, pay and private questions to you.
        </p>
        {report ? <FillResult report={report} /> : null}
      </section>
      {packet.intro ? (
        <section>
          <h2>
            {packet.intro.to
              ? `Message to ${packet.intro.to}`
              : "Short introduction"}
          </h2>
          <MessageBox about={{ openingId: id }} draft={packet.intro} />
        </section>
      ) : null}
      <CoverLetter id={id} letter={packet.letter} />
      <Referrers id={id} />
      <section>
        <h2>Practise these</h2>
        {packet.interview.length === 0 ? (
          <p className="soft">
            Confirm some proof to get questions about your own work.
          </p>
        ) : (
          <ul className="ja-list">
            {packet.interview.map((question) => (
              <li key={question}>{question}</li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

function CoverLetter({ id, letter }: { id: string; letter: Letter | null }) {
  const [text, setText] = useState<string | null>(null);
  const write = useAct(() => send<Letter>("POST", `/openings/${id}/letter`));
  const save = useAct((words: string) =>
    send("PUT", `/openings/${id}/letter`, { text: words }),
  );
  const shown = text ?? letter?.text ?? "";
  const edited = letter !== null && text !== null && text !== letter.text;
  const start = (
    <button
      type="button"
      disabled={write.isPending}
      onClick={() => {
        if (
          (edited || letter?.edited) &&
          !window.confirm("This replaces the changes you made. Go on?")
        )
          return;
        write.mutate(undefined, { onSuccess: () => setText(null) });
      }}
    >
      {write.isPending
        ? "Writing the letter"
        : letter
          ? "Write it again"
          : "Write a cover letter"}
    </button>
  );
  return (
    <section id="letter">
      <h2>Cover letter</h2>
      {letter ? (
        <>
          <label>
            <span className="soft">
              {letter.by === "qwen"
                ? "Qwen wrote this on your laptop, and only sentences your resume backs up were kept."
                : `These are your own resume lines. ${letter.problem ?? "Qwen gave too little that your resume backs up."}`}{" "}
              Add one line of your own about why you want this job.
            </span>
            <textarea
              rows={16}
              maxLength={10_000}
              value={shown}
              onChange={(event) => setText(event.target.value)}
              onBlur={() => {
                if (edited && shown.trim()) save.mutate(shown);
              }}
            />
          </label>
          {letter.removed.length > 0 ? (
            <details>
              <summary>
                Left out {plural(letter.removed.length, "sentence")} your resume
                does not back up
              </summary>
              <ul className="ja-why unknown">
                {letter.removed.map((item) => (
                  <li key={item.sentence}>
                    “{item.sentence}”{" "}
                    <span className="soft">{item.reason}</span>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
          <div className="ja-actions" style={{ marginTop: "0.8rem" }}>
            <button
              type="button"
              className="main"
              disabled={write.isPending}
              onClick={() => void copy(shown, "Cover letter")}
            >
              Copy letter
            </button>
            {start}
          </div>
        </>
      ) : (
        <>
          <p className="soft" style={{ marginBottom: "0.8rem" }}>
            Written from your resume only. Anything it does not say is left out.
          </p>
          {start}
        </>
      )}
    </section>
  );
}

function FillResult({ report }: { report: FillReport }) {
  const { filled, check } = report;
  const issues = check?.issues ?? [];
  const named = new Set(issues.map((issue) => issue.label));
  const rest = report.left.filter((row) => !named.has(row.label));
  return (
    <output className="ja-note ja-report">
      <h3>
        {filled.length > 0
          ? `Filled ${plural(filled.length, "field")}`
          : "Nothing was filled"}
      </h3>
      {filled.length > 0 ? (
        <p>{filled.join(", ")}</p>
      ) : (
        <p>
          The form is open in Chrome, but you have no saved answer for its
          simple questions.{" "}
          <Link to="/questions">Save your name, email and links</Link>, then try
          again.
        </p>
      )}
      {check && check.fields > 0 ? (
        <p>
          {check.qwen ? "The rules and Qwen" : "The rules"} checked{" "}
          {plural(check.fields, "filled field")}.
          {issues.length === 0
            ? " Nothing stood out. Read it once yourself, then press Submit."
            : ""}
        </p>
      ) : null}
      {issues.length > 0 ? (
        <div>
          <h3>Look at these before you press Submit</h3>
          <ul className="ja-why unknown">
            {issues.map((issue) => (
              <li key={issue.label}>
                <strong>{issue.label}</strong>: {issue.problem}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {rest.length > 0 ? (
        <div>
          <h3>{issues.length > 0 ? "Also left for you" : "Left for you"}</h3>
          <ul className="ja-why unknown">
            {rest.map((row) => (
              <li key={row.label}>{row.label}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </output>
  );
}
