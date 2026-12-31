// Fetches a program from its official release and checks it before use.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** Unpacks `url` into `folder`. `only` names the parts to take. */
export async function getArchive(url, folder, { sha256, only = [] } = {}) {
  const response = await fetch(url, { signal: AbortSignal.timeout(180_000) });
  if (!response.ok) throw new Error(`the download said ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (sha256 && createHash("sha256").update(bytes).digest("hex") !== sha256)
    throw new Error("the file is not the one its makers published");
  mkdirSync(folder, { recursive: true });
  const name = "download.tmp";
  writeFileSync(join(folder, name), bytes);
  // Windows has its own tar, which also opens zip files.
  const tar =
    process.platform === "win32"
      ? join(process.env.SystemRoot || "C:\\Windows", "System32", "tar.exe")
      : "tar";
  const { status } = spawnSync(tar, ["-xf", name, ...only], {
    cwd: folder,
    stdio: ["ignore", "ignore", "inherit"],
  });
  rmSync(join(folder, name));
  if (status !== 0) throw new Error("it could not be unpacked");
}
