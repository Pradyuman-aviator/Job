/**
 * The pay filter. A monthly stipend and a yearly salary are never turned into
 * each other, and a posting that states no pay is counted, not guessed.
 */
import type { StatedPay } from "@shared/agent-types";
import { readPay } from "./eligibility";

export type PayKind = keyof StatedPay;

export function statedPay(description: string): StatedPay {
  const { stipend, ctc } = readPay(description);
  const range = (found: { low: number; high: number } | null) =>
    found
      ? {
          low: Math.min(found.low, found.high),
          high: Math.max(found.low, found.high),
        }
      : null;
  return { stipend: range(stipend), ctc: range(ctc) };
}

/** A range passes when its top reaches the amount asked for. */
export function meetsPay(
  pay: StatedPay,
  kind: PayKind,
  least: number,
): "yes" | "no" | "unstated" {
  const range = pay[kind];
  if (!range) return "unstated";
  return range.high >= least ? "yes" : "no";
}
