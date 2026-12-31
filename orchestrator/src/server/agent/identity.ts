import type { SourceKind } from "@shared/agent-types";

export type JobAddress = {
  /** Stable identity: the employer's own requisition when it is known. */
  key: string;
  url: string;
  board: { kind: SourceKind; token: string } | null;
  jobId: string | null;
};
