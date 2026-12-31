// @vitest-environment node
import type { Opening, ProofItem } from "@shared/agent-types";
import { describe, expect, it, vi } from "vitest";
import { checkClaims } from "./claims";
import type { Chat, Toolbox } from "./qwen";
import {
  alumniLink,
  draftToStranger,
  type Found,
  findReferrers,
  isEmployersOrg,
  pickBest,
  type Read,
  roleBeside,
  worksThere,
} from "./referrers";

vi.mock("@server/db/index", () => ({ db: {} }));
vi.mock("@server/repositories/jobs", () => ({}));

const job = {
  title: "Backend Intern",
  employer: "Acme",
  description: "You will write Python.",
};
