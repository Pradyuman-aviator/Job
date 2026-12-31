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
