/** Role fit from verified work. No model is involved and no odds are claimed. */
import type {
  FitBand,
  ProofItem,
  RoleFamily,
  RoleFit,
} from "@shared/agent-types";
import { readLevel } from "./eligibility";
import { normalizeTitle } from "./text";

