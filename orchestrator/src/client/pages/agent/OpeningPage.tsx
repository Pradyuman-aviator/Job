import type {
  ClaimFinding,
  Contact,
  EvaluatedOpening,
  FormCheck,
  Packet,
  Referrer,
  ReferrerSearch,
  Submission,
} from "@shared/agent-types";
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { send, useAct, useAgent } from "./api";
import { ago, Decide, day, Facts, Head, Loading, plural, STATE } from "./parts";

type Detail = {
  evaluated: EvaluatedOpening;
  description: string;
  contacts: Contact[];
  submission: Submission | null;
};

export async function copy(text: string, what: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(`${what} copied`);
  } catch {
    toast.error("Your browser blocked copying. Select the text instead.");
  }
}

export function OpeningPage() {
  const { id = "" } = useParams();
  const query = useAgent<Detail>(`/openings/${id}`);
  if (!query.data) return <Loading query={query} />;
  const { evaluated: item, description, contacts, submission } = query.data;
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
                {opening.sourceKind === "jobicy" ? (
                  <>
                    {" "}
                    (
                    <a href={opening.url} target="_blank" rel="noreferrer">
                      listed on Jobicy
                    </a>
                    )
                  </>
                ) : null}
              </li>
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
          <MessageBox id={id} draft={packet.intro} />
        </section>
      ) : null}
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

/** People you do not know. You start the search and send every message. */
function Referrers({ id }: { id: string }) {
  const path = `/openings/${id}/referrers`;
  const [watching, setWatching] = useState(false);
  const query = useAgent<ReferrerSearch>(path, watching ? 2_000 : undefined);
  const find = useAct(() => send<ReferrerSearch>("POST", path));
  const data = query.data;
  const running = data?.running ?? false;
  useEffect(() => setWatching(running), [running]);
  if (!data) return <Loading query={query} />;
  return (
    <section>
      <h2>People who may refer you</h2>
      <p className="soft">
        Up to five people you do not know, from the employer's public GitHub,
        team page and blog. Nobody is contacted.
      </p>
      {data.people.length > 0 ? (
        <ul className="ja-list">
          {data.people.map((person) => (
            <ReferrerRow key={person.name} id={id} person={person} />
          ))}
        </ul>
      ) : data.at && !running ? (
        <p>Nobody found on the pages that could be read.</p>
      ) : null}
      {data.notes.length > 0 && !running ? (
        <ul className="small soft">
          {data.notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      ) : null}
      <div className="ja-actions" style={{ marginTop: "0.8rem" }}>
        <button
          type="button"
          disabled={running || find.isPending}
          onClick={() => find.mutate()}
        >
          {running
            ? "Looking for people"
            : data.at
              ? "Search again"
              : "Find people to ask"}
        </button>
        {data.alumni ? (
          <a
            className="btn"
            href={data.alumni}
            target="_blank"
            rel="noreferrer"
          >
            Find your college's alumni on LinkedIn
          </a>
        ) : null}
      </div>
      {running ? <output className="small soft">{data.now}</output> : null}
      {!running && data.at ? (
        <p className="small soft">
          Last searched {ago(data.at).toLowerCase()}.
        </p>
      ) : null}
      <College key={data.college} saved={data.college} />
    </section>
  );
}

function College({ saved }: { saved: string }) {
  const save = useAct(
    (college: string) => send("PUT", "/college", { college }),
    "College saved",
  );
  return (
    <details open={!saved}>
      <summary>{saved ? "Change your college" : "Add your college"}</summary>
      <form
        className="ja-form"
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          save.mutate(String(form.get("college") ?? ""));
        }}
      >
        <label>
          College name, or its LinkedIn page link
          <input name="college" defaultValue={saved} maxLength={200} />
          <span className="small soft">
            Used only for the alumni link. The page link gives closer results.
          </span>
        </label>
        <button type="submit" disabled={save.isPending}>
          Save college
        </button>
      </form>
    </details>
  );
}

function ReferrerRow({ id, person }: { id: string; person: Referrer }) {
  const sent = useAct(
    () =>
      send("POST", `/openings/${id}/referrers/messaged`, {
        name: person.name,
      }),
    "Noted. They are in People, with a follow-up date.",
  );
  return (
    <li>
      <h3>{person.name}</h3>
      {person.about ? <p>{person.about}</p> : null}
      <p className="small soft">{person.why}.</p>
      <ul className="small">
        {person.sources.map((source) => (
          <li key={source.url}>
            <a href={source.url} target="_blank" rel="noreferrer">
              {source.label}
            </a>
          </li>
        ))}
        <li>
          <a href={person.linkedin} target="_blank" rel="noreferrer">
            Look for {person.name} on LinkedIn
          </a>
        </li>
      </ul>
      <details>
        <summary>Message for {person.name}</summary>
        <MessageBox
          key={person.message}
          id={id}
          draft={{ text: person.message, findings: person.findings }}
        />
        {person.messagedAt ? (
          <p className="small soft">
            You messaged them on {day(person.messagedAt)}.
          </p>
        ) : (
          <button
            type="button"
            style={{ marginTop: "0.6rem" }}
            disabled={sent.isPending}
            onClick={() => sent.mutate()}
          >
            I sent it
          </button>
        )}
      </details>
    </li>
  );
}

function MessageBox({
  id,
  draft,
}: {
  id: string;
  draft: { text: string; findings: ClaimFinding[] };
}) {
  const [text, setText] = useState(draft.text);
  const [findings, setFindings] = useState(draft.findings);
  const [checked, setChecked] = useState(draft.text);
  const check = useAct(
    (words: string) =>
      send<ClaimFinding[]>("POST", "/proof/claims", {
        text: words,
        openingId: id,
      }),
    () => null,
  );
  const bad = findings.filter((finding) => !finding.ok);
  return (
    <>
      <label>
        <span className="soft">
          Edit it so it sounds like you. You send it yourself.
        </span>
        <textarea
          rows={9}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
      </label>
      {text !== checked ? (
        <p className="small soft">Check your edits before you copy this.</p>
      ) : bad.length > 0 ? (
        <ul className="ja-note">
          {bad.map((finding) => (
            <li key={finding.sentence}>
              “{finding.sentence}” {finding.reason}
            </li>
          ))}
        </ul>
      ) : (
        <p className="small" style={{ color: "var(--ok)" }}>
          Every claim matches your confirmed proof.
        </p>
      )}
      <div className="ja-actions" style={{ marginTop: "0.6rem" }}>
        <button
          type="button"
          disabled={check.isPending || text === checked}
          onClick={() =>
            check.mutate(text, {
              onSuccess: (result) => {
                setFindings(result);
                setChecked(text);
              },
            })
          }
        >
          Check claims
        </button>
        <button
          type="button"
          disabled={text !== checked || bad.length > 0}
          onClick={() => void copy(text, "Message")}
        >
          Copy message
        </button>
      </div>
    </>
  );
}
