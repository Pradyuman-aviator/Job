/** Everything needed for one application, built without a model. */

import * as jobsRepo from "@server/repositories/jobs";
import type {
  FormQuestion,
  Opening,
  Packet,
  ProofItem,
} from "@shared/agent-types";
import { buildSheet, listAnswers } from "./answers";
import { checkClaims } from "./claims";
import { evaluateOne } from "./evaluate";
import { feedFor } from "./feeds";
import { listContacts } from "./people";
import { listedSkills, listProof } from "./proof";
import { getOpening, getSource } from "./scan";
import { patch } from "./store";

