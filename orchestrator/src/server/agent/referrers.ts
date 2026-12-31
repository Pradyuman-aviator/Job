/**
 * People you do not know who may refer you. Only public pages are read:
 * GitHub's open API, and the employer's own team page and blog. Every person
 * needs a page that ties them to the employer. The app drafts; you send.
 */
import type {
  Opening,
  ProofItem,
  Referrer,
  ReferrerSearch,
} from "@shared/agent-types";
import { listAnswers } from "./answers";
import { checkClaims } from "./claims";
import { listYcIndia } from "./discover";
import { readPlace } from "./eligibility";
import { skillsIn } from "./fit";
import { claimLines, jobWords, leadProof } from "./packet";
import { addContact, listContacts, markMessaged, STRANGER } from "./people";
import { getParts } from "./pipeline";
import { listedSkills, listProof } from "./proof";
import { type Chat, chat, openToolbox, type Toolbox, wasSeen } from "./qwen";
import { getOpening } from "./scan";
import { nowIso, readKv, writeKv } from "./store";
import { normalizeName } from "./text";

const MOST = 5;
const GITHUB = "https://api.github.com";

export type Found = Omit<
  Referrer,
  "message" | "findings" | "linkedin" | "messagedAt"
> & {
  score: number;
};
export type Read = <T>(path: string) => Promise<T>;
type Job = Pick<Opening, "title" | "employer" | "description">;

/* GitHub */

export const readGitHub: Read = async <T>(path: string): Promise<T> => {
  const response = await fetch(`${GITHUB}${path}`, {
    headers: {
      accept: "application/vnd.github+json",
      "user-agent": "job-agent",
    },
