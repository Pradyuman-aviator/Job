/** Readers for employers' own public job boards. */
import type { FormQuestion, SourceKind } from "@shared/agent-types";
import { getJson } from "./net";
import { htmlToText } from "./text";

export type RawOpening = {
  jobId: string;
  /** Overrides the default identity, for feeds that carry many employers. */
  key?: string;
  employer: string | null;
  title: string;
  location: string;
  url: string;
  applyUrl: string;
  /** null means the list left it out and it must be read separately. */
  description: string | null;
  postedAt: string | null;
  deadlineAt: string | null;
  updatedToken: string | null;
};
export type Detail = {
  description: string;
  questions: FormQuestion[] | null;
  deadlineAt?: string | null;
};
export type Feed = {
  list(token: string): Promise<RawOpening[]>;
  detail?(token: string, jobId: string): Promise<Detail>;
};
