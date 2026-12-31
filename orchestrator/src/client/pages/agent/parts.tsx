import type {
  CheckState,
  EvaluatedOpening,
  FitBand,
  TodayBrief,
} from "@shared/agent-types";
import { type ReactNode, useEffect, useId, useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { toast } from "sonner";
import { setTheme, useTheme } from "@/client/lib/theme";
import { send, useAct, useAgent } from "./api";

export const plural = (count: number, one: string, many = `${one}s`) =>
  `${count.toLocaleString("en-IN")} ${count === 1 ? one : many}`;

export function day(value: string | null): string {
  if (!value) return "Not stated";
  return new Date(value).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year:
      new Date(value).getFullYear() === new Date().getFullYear()
        ? undefined
        : "numeric",
  });
}
export function ago(value: string | null): string {
  if (!value) return "Never";
  const minutes = Math.round((Date.now() - Date.parse(value)) / 60_000);
  if (minutes < 2) return "Just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${plural(hours, "hour")} ago`;
  const days = Math.round(hours / 24);
  return days < 31 ? `${plural(days, "day")} ago` : day(value);
}
export function until(value: string): string {
  const minutes = Math.round((Date.parse(value) - Date.now()) / 60_000);
  if (minutes < 0) return "Passed";
  if (minutes < 60) return `${minutes} min left`;
  const hours = Math.floor(minutes / 60);
  return hours < 48
    ? `${plural(hours, "hour")} left`
    : `${plural(Math.round(hours / 24), "day")} left`;
}
export const clock = (value: string) =>
  new Date(value).toLocaleString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  });

export const STATE: Record<CheckState, string> = {
  satisfied: "Meets it",
  preference: "For you to weigh",
  missing: "Not known",
  conflict: "Unclear",
  excluded: "Does not meet it",
};
export const BAND: Record<FitBand, string> = {
  strong: "Strong",
  good: "Good",
  stretch: "Stretch",
  weak: "Little proof yet",
  unread: "Not enough text",
};

/** Drawn size of each scene, so the page does not jump while it loads. */
const SCENES = {
  today: [593, 589],
  look: [619, 414],
  ask: [591, 469],
  stamp: [555, 538],
  letter: [560, 382],
  proof: [606, 490],
  line: [630, 403],
  coach: [464, 534],
  signs: [397, 583],
} as const;
export type Scene = keyof typeof SCENES;

/** The sparrow at work. It wriggles for a few seconds, then holds still. */
export function Doodle({ scene }: { scene: Scene }) {
  const base = `/doodles/${useTheme()}/${scene}`;
  const [width, height] = SCENES[scene];
  return (
    <picture className="ja-doodle">
      <source
        media="(prefers-reduced-motion: reduce)"
        srcSet={`${base}-still.webp`}
      />
      <img src={`${base}.webp`} width={width} height={height} alt="" />
    </picture>
  );
}

export function Icon({ name }: { name: string }) {
  return (
    <img
      className="ja-icon"
      src={`/doodles/${useTheme()}/icon/${name}.webp`}
      width={96}
      height={96}
      alt=""
    />
  );
}

const PATCHES = ["yellow", "sky", "green", "pink"];

/** The employer's first letter. The same employer always gets the same colour. */
export function Mark({ name }: { name: string }) {
  let sum = 0;
  for (const letter of name) sum += letter.charCodeAt(0);
  return (
    <span className={`ja-mark edge-${PATCHES[sum % 4]}`} aria-hidden="true">
      {name.trim().charAt(0).toUpperCase() || "?"}
    </span>
  );
}

const LINKS: Array<[string, string, string]> = [
  ["/", "Today", "today"],
  ["/openings", "Openings", "openings"],
  ["/questions", "Questions", "questions"],
  ["/applications", "Applications", "applications"],
  ["/inbox", "Inbox", "inbox"],
  ["/proof", "Proof", "proof"],
  ["/referrals", "Referrals", "star"],
  ["/people", "People", "people"],
  ["/coach", "Coach", "coach"],
  ["/sources", "Sources and rules", "sources"],
];
const MORE: typeof LINKS = [
  ["/design-resume", "Resume studio", "resume"],
  ["/jobs/ready", "Tracker", "calendar"],
  ["/settings", "Settings", "settings"],
];

/** The menu beside every page. `old` pages bring their own header and layout. */
export function Shell({
  children,
  old = false,
}: {
  children: ReactNode;
  old?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const theme = useTheme();
  const today = useAgent<TodayBrief>("/today");
  const count: Record<string, number | undefined> = {
    "/": today.data?.queue.length,
    "/questions": today.data?.questionCount,
    "/inbox": today.data?.urgent.length,
  };
  useEffect(() => {
    if (old) return;
    document.title = `${LINKS.find(([to]) => to === pathname)?.[1] ?? "Opening"}, Job`;
  }, [pathname, old]);
  const row = ([to, label, icon]: (typeof LINKS)[number]) => (
    <li key={to}>
      <NavLink to={to} end={to === "/"} onClick={() => setOpen(false)}>
        <Icon name={icon} />
        {label}
        {count[to] ? <span className="tag num">{count[to]}</span> : null}
      </NavLink>
    </li>
  );
  return (
    <div className="ja-frame">
      <nav className="ja ja-nav" aria-label="Job" data-open={open}>
        <div>
          <Link className="ja-brand" to="/">
            Job
          </Link>
          <button
            type="button"
            className="ja-menu"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            {open ? "Close" : "Menu"}
          </button>
        </div>
        {/* Choosing a page closes the phone menu. */}
        <ul>{LINKS.map(row)}</ul>
        <ul className="rest">
          {MORE.map(row)}
          <li>
            <button
              type="button"
              className="ja-nav-button"
              onClick={() => setTheme(theme === "day" ? "night" : "day")}
            >
              <Icon name={theme === "day" ? "moon" : "sun"} />
              {theme === "day" ? "Dark mode" : "Light mode"}
            </button>
          </li>
        </ul>
      </nav>
      {old ? (
        <div className="ja-old">{children}</div>
      ) : (
        <main className="ja ja-main">{children}</main>
      )}
    </div>
  );
}

export function Head({
  title,
  art,
  mark,
  children,
  action,
}: {
  title: string;
  art?: Scene;
  /** An employer to show beside the title. */
  mark?: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <header className="ja-head">
      <div>
        {mark ? (
          <div className="ja-title" style={{ marginBottom: "0.8rem" }}>
            <Mark name={mark} />
            <p>{mark}</p>
          </div>
        ) : null}
        <h1>{title}</h1>
        {children ? <p>{children}</p> : null}
        {action ? <div className="ja-actions">{action}</div> : null}
      </div>
      {art ? <Doodle scene={art} /> : null}
    </header>
  );
}

export function Loading({
  query,
}: {
  query: { error: unknown; refetch: () => unknown };
}) {
  if (!query.error) return <p className="soft">Loading</p>;
  return (
    <div className="ja-note">
      <p>
        {query.error instanceof Error
          ? query.error.message
          : "This page could not load."}
      </p>
      <button type="button" onClick={() => void query.refetch()}>
        Try again
      </button>
    </div>
  );
}

export function Empty({
  art,
  title,
  children,
  action,
}: {
  art: Scene;
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="ja-empty">
      <Doodle scene={art} />
      <div>
        <h2>{title}</h2>
        <p>{children}</p>
        {action ? <div className="ja-actions">{action}</div> : null}
      </div>
    </div>
  );
}

export function payLine(item: EvaluatedOpening): string | null {
  const pay = item.checks.find(
    (check) => check.key === "stipend" || check.key === "ctc",
  );
  return pay ? pay.detail.split(/\.\s|\.$/)[0] : null;
}

export function Facts({ item }: { item: EvaluatedOpening }) {
  const { opening } = item;
  const facts: Array<[string, string, ReactNode]> = [
    ["pin", "Place", opening.location || "Not stated"],
    ["coin", "Pay", payLine(item) ?? "Not stated"],
    ["star", "Role fit", BAND[item.fit.band]],
    ["calendar", "Posted", day(opening.postedAt)],
    opening.deadlineAt
      ? [
          "clock",
          "Closes",
          <span key="due" className="hot">
            {until(opening.deadlineAt)}
          </span>,
        ]
      : ["clock", "Last checked", ago(opening.verifiedAt)],
  ];
  return (
    <dl className="ja-facts">
      {facts.map(([icon, label, value]) => (
        <div key={label}>
          <Icon name={icon} />
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

const DECISIONS = [
  ["pursue", "Pursue"],
  ["later", "Later"],
  ["skip", "Skip"],
] as const;

export function Decide({ item }: { item: EvaluatedOpening }) {
  const { id, decision, title } = item.opening;
  const act = useAct(
    (next: string | null) =>
      send("POST", `/openings/${id}/decision`, { decision: next }),
    (_result, next) =>
      next === "later" ? "Saved. It comes back in 3 days." : null,
  );
  return (
    <>
      {DECISIONS.map(([value, label]) => (
        <button
          key={value}
          type="button"
          className={value === "pursue" ? "main" : undefined}
          aria-pressed={decision ? decision === value : undefined}
          aria-label={`${label}: ${title}`}
          disabled={act.isPending}
          onClick={() => act.mutate(decision === value ? null : value)}
        >
          {label}
        </button>
      ))}
    </>
  );
}

/** Hides a company, or shows it again, and offers the way back. */
export function useHide() {
  const act = useAct(
    (input: { employer: string; hidden: boolean }) =>
      send("POST", "/hidden", input),
    (_result, { employer, hidden }) => {
      if (!hidden) return `${employer} is shown again`;
      toast.success(`You will not see ${employer} again`, {
        duration: 10_000,
        action: {
          label: "Undo",
          onClick: () => act.mutate({ employer, hidden: false }),
        },
      });
      return null;
    },
  );
  return act;
}

export function HideCompany({ employer }: { employer: string }) {
  const hide = useHide();
  return (
    <button
      type="button"
      className="plain"
      aria-label={`Never show ${employer}`}
      disabled={hide.isPending}
      onClick={() => hide.mutate({ employer, hidden: true })}
    >
      Never show this company
    </button>
  );
}

/** A warning, not a verdict. The job stays in the list. */
export function GhostNote({ item }: { item: EvaluatedOpening }) {
  if (!item.ghost) return null;
  return (
    <p className="ja-note">
      <strong>May be a ghost job.</strong> {item.ghost} Ask someone there if
      they are still hiring before you spend time on it.
    </p>
  );
}

export function OpeningCard({ item }: { item: EvaluatedOpening }) {
  const { opening } = item;
  return (
    <article className="ja-sheet">
      <div className="ja-title">
        <Mark name={opening.employer} />
        <div>
          <h2>
            <Link to={`/openings/${opening.id}`}>{opening.title}</Link>
          </h2>
          <p>{opening.employer}</p>
        </div>
      </div>
      <Facts item={item} />
      <GhostNote item={item} />
      {opening.changeNote && opening.changedAt ? (
        <p className="ja-note">
          Changed {ago(opening.changedAt).toLowerCase()}. {opening.changeNote}
        </p>
      ) : null}
      {item.why.length + item.blockers.length > 0 ? (
        <div className="ja-reasons">
          {item.why.length > 0 ? (
            <div>
              <h3>Why it fits</h3>
              <ul className="ja-why">
                {item.why.slice(0, 4).map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </div>
          ) : null}
          {item.blockers.length > 0 ? (
            <div>
              <h3>Still unknown</h3>
              <ul className="ja-why unknown">
                {item.blockers.slice(0, 3).map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : null}
      {item.siblings.length > 0 ? (
        <p className="small">
          Also open in{" "}
          {item.siblings.slice(0, 4).map((other, index) => (
            <span key={other.id}>
              {index > 0 ? ", " : ""}
              <Link to={`/openings/${other.id}`}>
                {other.location || "another place"}
              </Link>
            </span>
          ))}
          . Each city is a separate application.
        </p>
      ) : null}
      <div className="ja-foot">
        <Decide item={item} />
        <HideCompany employer={opening.employer} />
        <span className="push soft small">
          Next: {item.nextAction[0].toLowerCase() + item.nextAction.slice(1)}
        </span>
      </div>
    </article>
  );
}

/** A file box that looks like one. Click it, use the keyboard, or drop a file. */
export function FilePick({
  title,
  hint,
  accept,
  busy,
  onFile,
}: {
  title: string;
  hint: string;
  accept: string;
  /** What is happening now, while a file is being read. */
  busy?: string | null;
  onFile: (file: File) => void;
}) {
  const [over, setOver] = useState(false);
  const id = useId();
  return (
    <label
      className={`ja-drop${over ? " over" : ""}`}
      aria-busy={Boolean(busy)}
      onDragOver={(event) => {
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => {
        event.preventDefault();
        setOver(false);
        const file = event.dataTransfer.files[0];
        if (file && !busy) onFile(file);
      }}
    >
      <input
        type="file"
        accept={accept}
        disabled={Boolean(busy)}
        aria-label={title}
        aria-describedby={id}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) onFile(file);
        }}
      />
      <span className="btn main" aria-hidden="true">
        {title}
      </span>
      <output id={id}>{busy ?? (over ? "Let go to add it" : hint)}</output>
    </label>
  );
}
