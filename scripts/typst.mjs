// Resume PDFs are made on this computer by Typst, a free program (Apache-2.0).
// It is fetched once from its official release and checked before it is used.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";

const VERSION = "0.14.2";
const FILES = {
  "win32-x64": [
    "typst-x86_64-pc-windows-msvc.zip",
    "51353994ac83218c3497052e89b2c432c53b9d4439cdc1b361e2ea4798ebfc13",
  ],
  "win32-arm64": [
    "typst-aarch64-pc-windows-msvc.zip",
    "1c4aaa0de000ab1787dda354c34f4fa1fe3c2525d3d038e692a3d7daa333d551",
  ],
  "darwin-x64": [
    "typst-x86_64-apple-darwin.tar.xz",
    "4e91d8e1e33ab164f949c5762e01ee3faa585c8615a2a6bd5e3677fa8506b249",
  ],
  "darwin-arm64": [
    "typst-aarch64-apple-darwin.tar.xz",
    "470aa49a2298d20b65c119a10e4ff8808550453e0cb4d85625b89caf0cedf048",
  ],
  "linux-x64": [
    "typst-x86_64-unknown-linux-musl.tar.xz",
    "a6044cbad2a954deb921167e257e120ac0a16b20339ec01121194ff9d394996d",
  ],
  "linux-arm64": [
    "typst-aarch64-unknown-linux-musl.tar.xz",
    "491b101aa40a3a7ea82a3f8a6232cabb4e6a7e233810082e5ac812d43fdcd47a",
  ],
};

const works = (path) =>
  spawnSync(path, ["--version"], { stdio: "ignore" }).status === 0;

/** The path of a working Typst, or null. The app runs without it. */
export async function findTypst(root) {
  const own = process.env.TYPST_BIN?.trim();
  if (own) return own;
  const folder = join(root, "tools", `typst-${VERSION}`);
  const name = process.platform === "win32" ? "typst.exe" : "typst";
  const inside = () =>
    existsSync(folder)
      ? readdirSync(folder)
          .map((entry) => join(folder, entry, name))
          .find(existsSync)
      : undefined;
  const ready = inside();
  if (ready && works(ready)) return ready;
  if (works("typst")) return "typst";

  const file = FILES[`${process.platform}-${process.arch}`];
  if (!file) return null;
  const [asset, sha256] = file;
  try {
    console.log("Getting Typst, which makes the resume PDFs. Only once.");
    const response = await fetch(
      `https://github.com/typst/typst/releases/download/v${VERSION}/${asset}`,
      { signal: AbortSignal.timeout(180_000) },
    );
    if (!response.ok) throw new Error(`the download said ${response.status}`);
    const bytes = Buffer.from(await response.arrayBuffer());
    if (createHash("sha256").update(bytes).digest("hex") !== sha256)
      throw new Error("the file is not the one Typst published");
    mkdirSync(folder, { recursive: true });
    const archive = join(folder, asset);
    writeFileSync(archive, bytes);
    // Windows has its own tar, which also opens zip files.
    const tar =
      process.platform === "win32"
        ? join(process.env.SystemRoot || "C:\\Windows", "System32", "tar.exe")
        : "tar";
    spawnSync(tar, ["-xf", asset], { cwd: folder, stdio: "inherit" });
    rmSync(archive);
    const path = inside();
    if (path && works(path)) return path;
    throw new Error("it did not start");
  } catch (error) {
    console.error(
      `Typst is missing, so resume PDFs will not work yet: ${error.message}. Start the app again to retry.`,
    );
    return null;
  }
}
