/** Keeps openings fresh while the laptop is on, and catches up after sleep. */
import { logger } from "@infra/logger";
import { sanitizeUnknown } from "@infra/sanitize";
import { discoverEmployers, prettify } from "./discover";
import { pullFromJobOps } from "./inbox";
import { addSource, scanAll, scanStatus } from "./scan";
import employers from "./seed-employers.json";
import { readKv, writeKv } from "./store";

