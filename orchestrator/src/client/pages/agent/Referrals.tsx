import type {
  ClaimFinding,
  ReferralRow,
  Referrals,
  Referrer,
  ReferrerSearch,
} from "@shared/agent-types";
import { type FormEvent, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { copy, send, useAct, useAgent } from "./api";
import { ago, day, Empty, Head, Loading, plural } from "./parts";

/** Strangers who may refer you. Type any company, or pick one of your jobs. */
export function ReferralsPage() {
  const [watching, setWatching] = useState(false);
  const query = useAgent<Referrals>("/referrals", watching ? 3_000 : undefined);
  const navigate = useNavigate();
  const start = useAct(
    (body: { employer: string; title: string }) =>
      send<{ id: string }>("POST", "/referrals", body),
    () => null,
  );
  const remove = useAct(
    (id: string) => send("DELETE", `/referrals/${id}`),
    "Removed",
  );
  const data = query.data;
  const busy = data
    ? [...data.searches, ...data.jobs].some((row) => row.running)
    : false;
  useEffect(() => setWatching(busy), [busy]);
  if (!data) return <Loading query={query} />;
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    start.mutate(
      {
        employer: String(form.get("employer")),
        title: String(form.get("title")),
      },
      { onSuccess: ({ id }) => navigate(`/referrals/${id}`) },
    );
  };
  return (
    <>
      <Head title="Referrals" art="line">
        People you do not know who may refer you. Type a company and the app
        searches the web, GitHub, team pages and blogs. You send every message.
      </Head>
      <form className="ja-row" onSubmit={submit}>
        <label>
          Company
          <input name="employer" required maxLength={100} />
        </label>
        <label>
          Role you want (optional)
          <input name="title" maxLength={100} />
        </label>
        <button type="submit" className="go" disabled={busy || start.isPending}>
          {busy ? "A search is running" : "Find people"}
        </button>
      </form>
      {data.webSearch ? null : (
        <p className="ja-note">
          Web search is not ready, so only GitHub, team pages and blogs are
          read. The first start sets it up in a few minutes.
        </p>
      )}
      {data.searches.length + data.jobs.length === 0 ? (
        <Empty art="line" title="No searches yet">
          Type a company above. Jobs you choose to pursue also appear here.
        </Empty>
      ) : null}
      {data.searches.length > 0 ? (
        <section>
          <h2>Your searches</h2>
          <Rows rows={data.searches} onRemove={(id) => remove.mutate(id)} />
        </section>
      ) : null}
      {data.jobs.length > 0 ? (
        <section>
          <h2>Jobs you are pursuing</h2>
          <Rows rows={data.jobs} />
        </section>
      ) : null}
    </>
  );
}

function Rows({
  rows,
  onRemove,
}: {
  rows: ReferralRow[];
  onRemove?: (id: string) => void;
}) {
  return (
    <ul className="ja-list">
      {rows.map((row) => (
        <li key={row.id} className="ja-item">
          <div>
            <h3>
              <Link to={`/referrals/${row.id}`}>{row.employer}</Link>
            </h3>
            {row.title ? <p className="small">{row.title}</p> : null}
            <p className="small soft">
              {row.running
                ? "Looking for people now"
                : row.at
                  ? `${plural(row.found, "person", "people")} found, ${ago(row.at).toLowerCase()}`
                  : "Not searched yet"}
            </p>
          </div>
          <div className="ja-actions">
            <Link className="btn" to={`/referrals/${row.id}`}>
              {row.at ? "See people" : "Open"}
            </Link>
            {onRemove ? (
              <button
                type="button"
                className="plain"
                disabled={row.running}
                onClick={() => onRemove(row.id)}
              >
                Remove
              </button>
            ) : null}
          </div>
        </li>
      ))}
    </ul>
  );
}

export function ReferralPage() {
  const { id = "" } = useParams();
  const query = useAgent<ReferrerSearch>(`/referrals/${id}`);
  if (!query.data) return <Loading query={query} />;
  return (
    <>
      <Head
        title={query.data.employer}
        mark={query.data.title || "Any role"}
        art="line"
      >
        <Link to="/referrals">All referral searches</Link>
      </Head>
      <Referrers id={id} />
    </>
  );
}

/** People you do not know. You start the search and send every message. */
export function Referrers({ id }: { id: string }) {
  const path = `/referrals/${id}`;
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
        Up to ten people you do not know, from a web search, the employer's
        public GitHub, team page and blog. Nobody is contacted.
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
      send("POST", `/referrals/${id}/messaged`, {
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
        {person.sources.some(
          (source) => source.url === person.linkedin,
        ) ? null : (
          <li>
            <a href={person.linkedin} target="_blank" rel="noreferrer">
              Look for {person.name} on LinkedIn
            </a>
          </li>
        )}
      </ul>
      <details>
        <summary>Message for {person.name}</summary>
        <MessageBox
          key={person.message}
          about={{ referralId: id }}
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

export function MessageBox({
  about,
  draft,
}: {
  about: { openingId: string } | { referralId: string };
  draft: { text: string; findings: ClaimFinding[] };
}) {
  const [text, setText] = useState(draft.text);
  const [findings, setFindings] = useState(draft.findings);
  const [checked, setChecked] = useState(draft.text);
  const check = useAct(
    (words: string) =>
      send<ClaimFinding[]>("POST", "/proof/claims", {
        text: words,
        ...about,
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
