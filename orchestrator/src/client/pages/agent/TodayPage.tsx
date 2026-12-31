import type { AgentRules, TodayBrief } from "@shared/agent-types";
import { useEffect } from "react";
import { Link } from "react-router-dom";
import { send, useAct, useAgent } from "./api";
import { ago, Empty, Head, Loading, OpeningCard, plural, until } from "./parts";

/** Counts minutes spent with this page in front of you, for the result page. */
function useReviewTimer(active: boolean) {
  useEffect(() => {
    if (!active) return;
    let moved = true;
    const mark = () => {
      moved = true;
    };
    const events = ["pointermove", "keydown", "scroll"] as const;
    for (const name of events)
      window.addEventListener(name, mark, { passive: true });
    const timer = window.setInterval(() => {
      if (moved && !document.hidden)
        void send("POST", "/review-minute").catch(() => undefined);
      moved = false;
    }, 60_000);
    return () => {
      window.clearInterval(timer);
      for (const name of events) window.removeEventListener(name, mark);
    };
  }, [active]);
}

const SETUP_QUESTIONS = 7;

function Setup({ brief }: { brief: TodayBrief }) {
  const left = Math.max(0, SETUP_QUESTIONS - brief.setup.answers);
  const steps = [
    {
      done: brief.setup.proof > 0,
      title: "Add your resume",
      detail: "Approve the lines that are true. Only those count as proof.",
      to: "/proof",
    },
    {
      done: left === 0,
      title: `Answer ${plural(left, "question")} about you`,
      detail: "Every job is checked against these. Nothing is guessed.",
      to: "/questions",
    },
  ];
  if (steps.every((step) => step.done)) return null;
  return (
    <section className="ja-note" aria-labelledby="setup">
      <h2 id="setup">Finish setup for better matches</h2>
      <ul className="ja-why unknown">
        {steps
          .filter((step) => !step.done)
          .map((step) => (
            <li key={step.to}>
              <Link to={step.to}>{step.title}</Link>. {step.detail}
            </li>
          ))}
      </ul>
    </section>
  );
}

export function TodayPage() {
  const query = useAgent<TodayBrief>("/today", 60_000);
  const rules = useAgent<AgentRules>("/rules");
  const brief = query.data;
  const scan = useAct(() => send("POST", "/scan"), "Checking employers now");
  const running = brief?.scan.running ?? false;
  const { refetch } = query;
  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => void refetch(), 4_000);
    return () => window.clearInterval(timer);
  }, [running, refetch]);
  useReviewTimer((brief?.queue.length ?? 0) > 0);
  if (!brief) return <Loading query={query} />;

  const today = new Date().toLocaleDateString("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
  const { scan: status, counts } = brief;
  return (
    <>
      <Head
        title={today}
        action={
          <button
            type="button"
            disabled={running}
            onClick={() => scan.mutate()}
          >
            {running
              ? `Checking ${status.done} of ${status.total}`
              : "Check for new jobs"}
          </button>
        }
      >
        {status.finishedAt
          ? `${plural(brief.queue.length, "job")} to review. Employers checked ${ago(status.finishedAt).toLowerCase()}.`
          : "The first check takes about a minute."}
        {counts.failedSources > 0 ? (
          <>
            {" "}
            <Link to="/sources">
              {plural(counts.failedSources, "employer")} could not be checked
            </Link>
            .
          </>
        ) : null}
      </Head>
      <div className="ja-two ja-today">
        {brief.urgent.length + brief.plan.length > 0 ? (
          <aside className="ja-side">
            {brief.urgent.length > 0 ? (
              <section className="ja-note hot-note">
                <h2>Dated email</h2>
                <ul className="ja-stack">
                  {brief.urgent.slice(0, 4).map((mail) => (
                    <li key={mail.id}>
                      <Link to="/inbox">{mail.subject}</Link>
                      {mail.dueAt ? (
                        <span className="hot"> {until(mail.dueAt)}</span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
            {brief.plan.length > 0 ? (
              <section>
                <h2>
                  Your {brief.plan.reduce((sum, step) => sum + step.minutes, 0)}{" "}
                  minutes
                </h2>
                <ol className="ja-plan">
                  {brief.plan.map((step) => (
                    <li key={step.title}>
                      {step.link.startsWith("/#") ? (
                        <a href={step.link.slice(1)}>{step.title}</a>
                      ) : (
                        <Link to={step.link}>{step.title}</Link>
                      )}
                      <span className="soft num">{step.minutes} min</span>
                      <small>{step.detail}</small>
                    </li>
                  ))}
                </ol>
              </section>
            ) : null}
          </aside>
        ) : null}
        <div className="ja-stack" id="queue">
          <Setup brief={brief} />
          {brief.setup.proof === 0 && brief.queue.length > 0 ? (
            <p className="soft">
              This is a preview. Your real list starts once you confirm some
              proof.
            </p>
          ) : null}
          {brief.queue.map((item) => (
            <OpeningCard key={item.opening.id} item={item} />
          ))}
          {brief.queue.length === 0 ? (
            running || !status.finishedAt ? (
              <Empty art="look" title="Looking at employers' own job pages">
                {status.total > 0
                  ? `${status.done} of ${status.total} checked, ${plural(status.found, "new opening")} so far.`
                  : "Your first list appears here when the check ends."}
              </Empty>
            ) : (
              <Empty
                art="look"
                title="That is everything for today"
                action={
                  <Link className="btn" to="/openings">
                    Browse all openings
                  </Link>
                }
              >
                {brief.waiting.length > 0
                  ? `Use the time on ${plural(brief.waiting.length, "application")} you chose to pursue.`
                  : "Weak matches are not added to fill the list. New jobs come with the next check."}
              </Empty>
            )
          ) : null}
          {brief.changed.length > 0 ? (
            <section>
              <h2>Changed since you saw them</h2>
              <div className="ja-stack">
                {brief.changed.map((item) => (
                  <OpeningCard key={item.opening.id} item={item} />
                ))}
              </div>
            </section>
          ) : null}
        </div>
        <aside className="ja-side">
          {brief.urgent.length > 0 ? (
            <section className="ja-note hot-note">
              <h2>Dated email</h2>
              <ul className="ja-stack">
                {brief.urgent.slice(0, 4).map((mail) => (
                  <li key={mail.id}>
                    <Link to="/inbox">{mail.subject}</Link>
                    {mail.dueAt ? (
                      <span className="hot"> {until(mail.dueAt)}</span>
                    ) : null}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {brief.plan.length > 0 ? (
            <section>
              <h2>
                Your {brief.plan.reduce((sum, step) => sum + step.minutes, 0)}{" "}
                minutes
              </h2>
              <ol className="ja-plan">
                {brief.plan.map((step) => (
                  <li key={step.title}>
                    {step.link.startsWith("/#") ? (
                      <a href={step.link.slice(1)}>{step.title}</a>
                    ) : (
                      <Link to={step.link}>{step.title}</Link>
                    )}
                    <span className="soft num">{step.minutes} min</span>
                    <small>{step.detail}</small>
                  </li>
                ))}
              </ol>
            </section>
          ) : null}
          {brief.waiting.length > 0 ? (
            <section>
              <h2>In progress</h2>
              <ul className="ja-stack">
                {brief.waiting.slice(0, 5).map((item) => (
                  <li key={item.opening.id}>
                    <Link to={`/openings/${item.opening.id}`}>
                      {item.opening.title}
                    </Link>
                    <br />
                    <span className="soft small">{item.opening.employer}</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          <section>
            <h2>Where the rest went</h2>
            <p className="small soft">
              {plural(counts.open, "opening")} in India or remote could suit
              you.{" "}
              <Link to="/openings?view=excluded">
                {plural(counts.excluded, "job was", "jobs were")} excluded by a
                rule
              </Link>
              , and {plural(counts.offRole, "other")} are not software roles.
            </p>
          </section>
          {rules.data?.coachOn ? (
            <CoachNote waiting={brief.waiting.length} />
          ) : null}
        </aside>
      </div>
    </>
  );
}

function CoachNote({ waiting }: { waiting: number }) {
  return (
    <section>
      <h2>One small step</h2>
      <p className="small">
        {waiting > 0
          ? "Open one application and do only the first part. Starting is the hard bit."
          : "Decide when tomorrow's 15 minutes will be. "}
        {waiting === 0 ? <Link to="/coach">Set a time</Link> : null}
      </p>
    </section>
  );
}
