/**
 * Checks each sentence of a draft against confirmed proof. A number has to
 * appear in one proof item; it cannot be assembled from several.
 */
import type { ClaimFinding, ProofItem } from "@shared/agent-types";
import { skillsIn } from "./fit";
import { sentences } from "./text";

