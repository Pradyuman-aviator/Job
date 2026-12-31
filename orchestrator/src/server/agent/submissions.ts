/**
 * What was actually sent. When the result is unknown the app refuses to
 * start again until the user has checked, so nobody applies twice by accident.
 */
import type { Submission, SubmissionState } from "@shared/agent-types";
import {
  all,
  get,
  insert,
  logEvent,
  newId,
  nowIso,
  patch,
  tenant,
} from "./store";

const NEXT: Record<SubmissionState, SubmissionState[]> = {
  preparing: ["submitted", "uncertain", "confirmed", "preparing"],
  submitted: ["confirmed", "uncertain"],
  uncertain: ["submitted", "confirmed"],
  confirmed: [],
};

export function getSubmission(openingId: string): Submission | null {
  return listSubmissions().find((item) => item.openingId === openingId) ?? null;
}

export function setSubmission(
  openingId: string,
  state: SubmissionState,
  input: {
    receipt?: string;
    note?: string;
    snapshot?: string;
    checkedNotReceived?: boolean;
  } = {},
): void {
  const old = get(
    "SELECT * FROM agent_submissions WHERE tenant_id=? AND opening_id=?",
    tenant(),
    openingId,
  );
  if (!old) {
    insert("agent_submissions", {
      id: newId(),
      tenant_id: tenant(),
      opening_id: openingId,
      state,
      at: nowIso(),
      receipt: input.receipt ?? null,
      note: input.note ?? "",
      snapshot: input.snapshot ?? "",
    });
  } else {
    const from = old.state as SubmissionState;
    const restart =
      from === "uncertain" && state === "preparing" && input.checkedNotReceived;
    if (from !== state && !NEXT[from].includes(state) && !restart)
      throw new Error(
        from === "uncertain"
          ? "Check with the employer's site or your email first. Confirm it was not received before trying again."
          : `This application is already ${from}.`,
      );
    patch("agent_submissions", String(old.id), {
      state,
      at: nowIso(),
      ...(input.receipt ? { receipt: input.receipt } : {}),
      ...(input.note ? { note: input.note } : {}),
      ...(input.snapshot ? { snapshot: input.snapshot } : {}),
    });
  }
  if (
    (state === "submitted" || state === "confirmed") &&
    !["submitted", "confirmed"].includes(String(old?.state))
  )
    logEvent("application", openingId);
}

export function listSubmissions(): Submission[] {
  return all(
    `SELECT s.*, o.employer, o.title, o.location FROM agent_submissions s
     JOIN agent_openings o ON o.id=s.opening_id WHERE s.tenant_id=? ORDER BY s.at DESC`,
    tenant(),
  ).map((row) => ({
    id: String(row.id),
    openingId: String(row.opening_id),
    employer: String(row.employer),
    title: String(row.title),
    location: String(row.location),
    state: row.state as SubmissionState,
    at: String(row.at),
    receipt: row.receipt as string | null,
    note: String(row.note),
  }));
}
