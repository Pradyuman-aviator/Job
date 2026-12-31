import type { ProofItem } from "@shared/agent-types";
import { type ChangeEvent, type FormEvent, useState } from "react";
import { send, useAct, useAgent } from "./api";
import { Empty, Head, Loading, plural } from "./parts";

type Data = { items: ProofItem[]; listed: string[] };

function Import({ open }: { open: boolean }) {
  const add = useAct(
    (body: { text: string; name?: string }) =>
      send<{ added: number; listed: number }>("POST", "/proof/import", body),
    (result) =>
      result.added > 0
        ? `${plural(result.added, "line")} added. Check each one.`
        : "Nothing new was found in that file",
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
