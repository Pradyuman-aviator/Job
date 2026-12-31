/**
 * Turns a resume into separate proof items. Nothing imported counts as
 * evidence until the user confirms it.
 */
import type { LinkStatus, ProofItem, ProofStatus } from "@shared/agent-types";
import { domainsIn, skillsIn } from "./fit";
import { publicFetch } from "./net";
import {
  all,
  get,
  insert,
  newId,
  nowIso,
  patch,
  type Row,
  readKv,
  run,
  tenant,
  writeKv,
} from "./store";

