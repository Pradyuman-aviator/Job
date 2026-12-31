// @vitest-environment node
import type { ProofItem } from "@shared/agent-types";
import { describe, expect, it, vi } from "vitest";
import { buildSheet, readQuestion } from "./answers";
import { checkClaims } from "./claims";
import { readDeadline } from "./deadlines";
import { readJobPosting } from "./discover";
import {
  checkEligibility,
  type Facts,
  readBatches,
  readLevel,
  readPay,
  readPlace,
  readYears,
  verdictOf,
} from "./eligibility";
import { readFamily, scoreFit, skillsIn } from "./fit";
import { canonicalUrl, readJobAddress } from "./identity";
import { matchOpenings, readKind } from "./inbox";
import { isPrivateAddress } from "./net";
import { parseCsv } from "./people";
import { parseResume } from "./proof";
import { DEFAULT_RULES } from "./store";
import { htmlToText } from "./text";

