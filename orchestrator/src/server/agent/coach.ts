/**
 * The optional Coach. It counts actions, which you control, and never
 * predicts whether an employer will reply. There are no streaks to lose.
 */
import type { CoachState } from "@shared/agent-types";
import { type Posting, readPay } from "./eligibility";
import { evaluateAll, loadOpenings } from "./evaluate";
import { countEvents, get, readKv, tenant, writeKv } from "./store";
import { dayInIndia } from "./today";

