/**
 * Signs that nobody is hiring behind a posting. A sign is not proof, so the job
 * stays in the list with a warning and the reason for it.
 */
import type { Opening } from "@shared/agent-types";

const DAY = 86_400_000;
export const GHOST_DAYS = 90;

export function ghostSign(
  opening: Pick<
    Opening,
    "state" | "postedAt" | "firstSeenAt" | "repostOf" | "changeNote"
  >,
  now: number,
): string | null {
  if (opening.state === "closed") return null;
  const signs: string[] = [];
  const since = Date.parse(opening.postedAt ?? opening.firstSeenAt);
  const days = Math.floor((now - since) / DAY);
  if (days > GHOST_DAYS)
    signs.push(
      `${opening.postedAt ? "posted" : "first seen here"} ${days.toLocaleString("en-IN")} days ago and still listed`,
    );
  if (opening.repostOf) signs.push("the same job closed and was posted again");
  else if (opening.changeNote?.startsWith("Opened again"))
    signs.push("it closed and then opened again");
  if (signs.length === 0) return null;
  const text = signs.join(", and ");
  return `${text[0].toUpperCase()}${text.slice(1)}.`;
}
