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
const org = {
  login: "acme",
  name: "Acme Inc",
  blog: "https://www.acme.example",
  html_url: "https://github.com/acme",
};
const repo = (name: string, language: string) => ({
  name,
  full_name: `acme/${name}`,
  html_url: `https://github.com/acme/${name}`,
  language,
  description: "",
  topics: [],
  fork: false,
  archived: false,
});
const person = (login: string, company: string | null, bio = "") => ({
  login,
  name: `${login} Example`,
  company,
  bio,
  location: null,
  html_url: `https://github.com/${login}`,
});
