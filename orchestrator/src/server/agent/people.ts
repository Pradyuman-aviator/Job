/** People you already know. The app drafts; you send. */
import type { Contact } from "@shared/agent-types";
import {
  all,
  get,
  insert,
  logEvent,
  newId,
  nowIso,
  patch,
  type Row,
  run,
  tenant,
} from "./store";
import { normalizeName } from "./text";

