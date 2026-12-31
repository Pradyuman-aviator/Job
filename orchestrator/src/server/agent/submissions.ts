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

