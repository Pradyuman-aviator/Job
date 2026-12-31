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
