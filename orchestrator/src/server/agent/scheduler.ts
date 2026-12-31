/** Keeps openings fresh while the laptop is on, and catches up after sleep. */
import { logger } from "@infra/logger";
import { sanitizeUnknown } from "@infra/sanitize";
import { discoverEmployers, prettify } from "./discover";
import { FREEHIRE_SEARCHES } from "./freehire";
import { pullFromJobOps } from "./inbox";
import { runQwenWork } from "./pipeline";
import { addSource, scanAll, scanStatus } from "./scan";
import employers from "./seed-employers.json";
import { readKv, writeKv } from "./store";

const HOUR = 3_600_000;
const SCAN_EVERY = 6 * HOUR;
const DISCOVER_EVERY = 72 * HOUR;

export function seedEmployers(): void {
  // Has its own mark, so apps that were set up earlier get it too.
  if (!readKv("seeded_freehire", false)) {
    for (const [token, { label }] of Object.entries(FREEHIRE_SEARCHES))
      addSource("freehire", token, label, "Freehire");
    writeKv("seeded_freehire", true);
  }
  if (readKv("seeded", false)) return;
  for (const [kind, token, name] of employers)
    addSource(
      kind as "greenhouse" | "lever" | "ashby",
      token,
      name ?? prettify(token),
      "seed",
    );
  addSource("jobicy", "apac", "Jobicy, remote APAC", "Jobicy");
  writeKv("seeded", true);
}

let busy = false;
export async function runScan(withDiscovery: boolean): Promise<void> {
  if (busy) return;
  busy = true;
  try {
    seedEmployers();
    await scanAll();
    pullFromJobOps();
    if (withDiscovery) await discoverEmployers();
    // Runs on its own: the list is ready without waiting for a model.
    void runQwenWork();
  } catch (error) {
    logger.error("Job Agent scan failed", { error: sanitizeUnknown(error) });
  } finally {
    busy = false;
  }
}

const olderThan = (at: string | null, limit: number) =>
  !at || Date.now() - Date.parse(at) > limit;

export function startAgentScheduler(): void {
  const tick = () => {
    // A source added by an update is read at once.
    // Compares clock times, so hours asleep count as time passed.
    if (
      !readKv("seeded_freehire", false) ||
      olderThan(scanStatus().finishedAt, SCAN_EVERY)
    )
      void runScan(
        olderThan(
          readKv<string | null>("last_discovery", null),
          DISCOVER_EVERY,
        ),
      );
  };
  setTimeout(tick, 4_000).unref();
  setInterval(tick, 10 * 60_000).unref();
}
