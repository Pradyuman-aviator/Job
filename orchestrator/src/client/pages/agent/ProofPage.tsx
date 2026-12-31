import type { ProofItem } from "@shared/agent-types";
import { type FormEvent, useState } from "react";
import { send, useAct, useAgent } from "./api";
import { Empty, FilePick, Head, Loading, plural } from "./parts";
import { readResumeFile } from "./resume-file";

type Data = { items: ProofItem[]; listed: string[] };

function Import() {
  const said = (result: { added: number }) =>
    result.added > 0
      ? `${plural(result.added, "line")} added. Check each one.`
      : "Nothing new was found in that resume";
  const save = (body: { text: string; name?: string }) =>
    send<{ added: number; listed: number }>("POST", "/proof/import", body);
  const add = useAct(save, said);
  const addFile = useAct(
    async (file: File) =>
      save({ text: await readResumeFile(file), name: file.name }),
    said,
  );
  const pick = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) add.mutate({ text: await file.text(), name: file.name });
    event.target.value = "";
  };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    add.mutate(
      { text: String(new FormData(form).get("text")) },
      { onSuccess: () => form.reset() },
    );
  };
  return (
    <details open={open}>
      <summary>Add your resume</summary>
      <div className="ja-form">
        <label>
          Resume file (.tex, .txt or .md)
          <input
            type="file"
            accept=".tex,.txt,.md"
            onChange={(event) => void pick(event)}
          />
        </label>
        <form className="ja-form" onSubmit={submit}>
          <label>
            Or paste the text of your PDF
            <textarea name="text" required />
          </label>
          <div>
            <button type="submit" className="main" disabled={add.isPending}>
              Read resume
            </button>
          </div>
        </form>
      </div>
    </details>
  );
}

export function ProofPage() {
  const query = useAgent<Data>("/proof");
  const links = useAct(
    () =>
      send<{ checked: number; broken: number }>("POST", "/proof/check-links"),
    (result) =>
      result.broken > 0
        ? `${plural(result.broken, "dead link")} found`
        : `${plural(result.checked, "link")} checked, none dead`,
  );
  const confirmAll = useAct(
    (ids: string[]) =>
      Promise.all(
        ids.map((id) => send("PATCH", `/proof/${id}`, { status: "confirmed" })),
      ),
    "Confirmed",
  );
  if (!query.data) return <Loading query={query} />;
  const { items, listed } = query.data;
  const groups = [...new Set(items.map((item) => item.group))];
  const waiting = items.filter((item) => item.status === "unconfirmed").length;
  return (
    <>
      <Head
        title="Proof"
        action={
          items.some((item) => item.sourceUrl) ? (
            <button
              type="button"
              disabled={links.isPending}
              onClick={() => links.mutate()}
            >
              {links.isPending ? "Checking links" : "Check links"}
            </button>
          ) : undefined
        }
      >
        {waiting > 0
          ? `${plural(waiting, "line")} waiting for you. Only confirmed lines are used in drafts and matching.`
          : "The app writes only what is confirmed here."}
      </Head>
      {items.length === 0 ? (
        <Empty art="stamp" title="Nothing to vouch for yet">
          Add your resume. Each line becomes one piece of proof that you
          confirm, edit or block.
        </Empty>
      ) : null}
      <Import open={items.length === 0} />
      {groups.map((group) => {
        const list = items.filter((item) => item.group === group);
        const open = list.filter((item) => item.status === "unconfirmed");
        return (
          <section key={group}>
            <div
              className="ja-row"
              style={{
                justifyContent: "space-between",
                marginBottom: "0.6rem",
              }}
            >
              <h2>{group.replace(/\s*\|\s*/, ", ")}</h2>
              {open.length > 1 ? (
                <button
                  type="button"
                  disabled={confirmAll.isPending}
                  onClick={() => confirmAll.mutate(open.map((item) => item.id))}
                >
                  All {open.length} are true
                </button>
              ) : null}
            </div>
            <ul className="ja-list">
              {list.map((item) => (
                <Item key={item.id} item={item} />
              ))}
            </ul>
          </section>
        );
      })}
      {listed.length > 0 ? (
        <section>
          <h2>Skills your resume lists</h2>
          <p>{listed.join(", ")}</p>
          <p className="small soft">
            A listed skill counts for half as much as one with proof.
          </p>
        </section>
      ) : null}
    </>
  );
}

const LABEL = {
  unconfirmed: "Not confirmed",
  confirmed: "Confirmed",
  blocked: "Blocked",
};

function Item({ item }: { item: ProofItem }) {
  const [editing, setEditing] = useState(false);
  const change = useAct((body: Record<string, unknown>) =>
    send("PATCH", `/proof/${item.id}`, body),
  );
  const remove = useAct(() => send("DELETE", `/proof/${item.id}`), "Deleted");
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    change.mutate(
      {
        text: String(data.get("text")),
        sourceUrl: String(data.get("url")).trim() || null,
        status: "confirmed",
      },
      { onSuccess: () => setEditing(false) },
    );
  };
  if (editing)
    return (
      <li>
        <form className="ja-form" onSubmit={submit}>
          <label>
            What you did
            <textarea name="text" required defaultValue={item.text} />
          </label>
          <label>
            Link to it
            <input name="url" type="url" defaultValue={item.sourceUrl ?? ""} />
          </label>
          <div className="ja-actions">
            <button type="submit" className="main">
              Save and confirm
            </button>
            <button type="button" onClick={() => setEditing(false)}>
              Cancel
            </button>
          </div>
        </form>
      </li>
    );
  return (
    <li className="ja-stack" style={{ gap: "0.5rem" }}>
      <p>{item.text}</p>
      {item.sourceUrl ? (
        <p className="small">
          <a href={item.sourceUrl} target="_blank" rel="noreferrer">
            {item.sourceUrl.replace(/^https?:\/\//, "").slice(0, 70)}
          </a>
          {item.linkStatus === "broken" ? (
            <span className="hot"> This link is dead for other people.</span>
          ) : null}
        </p>
      ) : null}
      <div className="ja-actions">
        <span
          className={`ja-state ${item.status === "confirmed" ? "ok" : item.status === "blocked" ? "failed" : "missing"}`}
        >
          {LABEL[item.status]}
        </span>
        {item.status !== "confirmed" ? (
          <button
            type="button"
            onClick={() => change.mutate({ status: "confirmed" })}
          >
            This is true
          </button>
        ) : null}
        <button type="button" onClick={() => setEditing(true)}>
          Edit
        </button>
        {item.status !== "blocked" ? (
          <button
            type="button"
            className="plain"
            onClick={() => change.mutate({ status: "blocked" })}
          >
            Do not use
          </button>
        ) : (
          <button
            type="button"
            className="plain"
            onClick={() => remove.mutate()}
          >
            Delete
          </button>
        )}
      </div>
    </li>
  );
}
