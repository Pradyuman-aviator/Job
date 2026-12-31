import type { EvaluatedOpening } from "@shared/agent-types";
import { type FormEvent, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { send, useAct, useAgent } from "./api";
import { BAND, day, Empty, Head, Loading, plural } from "./parts";

const VIEWS: Array<[string, string]> = [
  ["possible", "Could suit you"],
  ["pursuing", "Pursuing"],
  ["excluded", "Excluded by a rule"],
  ["skipped", "Skipped"],
  ["closed", "Closed"],
  ["off", "Other roles"],
];

type AddResult = {
  status: "added" | "known" | "needs_text";
  id?: string;
  reason?: string;
  title?: string;
  employer?: string;
  location?: string;
};

function AddJob() {
  const navigate = useNavigate();
  const [need, setNeed] = useState<AddResult | null>(null);
  const add = useAct((body: Record<string, string>) =>
    send<AddResult>("POST", "/openings", body),
  );
