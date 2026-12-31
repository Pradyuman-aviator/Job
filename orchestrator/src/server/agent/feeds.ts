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

const iso = (value: unknown): string | null => {
  if (value === null || value === undefined || value === "") return null;
  const date = new Date(value as string | number);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
};
const slug = (token: string) => encodeURIComponent(token);

type GreenhouseJob = {
  id: number;
  title: string;
  company_name?: string;
  location?: { name?: string };
  offices?: Array<{ name?: string; location?: string | null }>;
  absolute_url: string;
  updated_at?: string;
  first_published?: string;
  application_deadline?: string | null;
  content?: string;
  questions?: Array<{
    label: string;
    required: boolean | null;
    fields: Array<{ type: string }>;
  }>;
};
