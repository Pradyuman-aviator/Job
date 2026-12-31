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
