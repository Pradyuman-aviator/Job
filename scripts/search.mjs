// Web search without a key or an account: SearXNG (AGPL-3.0) runs on this
// computer and asks the public search engines. Only this computer can reach it.
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { getArchive } from "./get.mjs";

const COMMIT = "66aa12c6f5fa1a76d4be1918c6c1cd296f18a749";
const UV = "0.14.0";
const FILES = {
  "win32-x64": [
    "uv-x86_64-pc-windows-msvc.zip",
    "4599e5fcab7f4eb1c1524c2ead0a95f825971b5d32015cdc22477193b4b7e27f",
  ],
  "win32-arm64": [
    "uv-aarch64-pc-windows-msvc.zip",
    "8499027486706f43a068b484e8ff22cc2eafe84d9207da46de848832544ff404",
  ],
  "darwin-x64": [
    "uv-x86_64-apple-darwin.tar.gz",
    "07fdb9ee2c47f75a690aa112499a47795d16f4d4c6003e1fb039d129a7f75f45",
  ],
  "darwin-arm64": [
    "uv-aarch64-apple-darwin.tar.gz",
    "9f29a3f22aff771cb5695eb5e3f77e359177e6d09ea0278b0aa3928ec6b63fb1",
  ],
  "linux-x64": [
    "uv-x86_64-unknown-linux-gnu.tar.gz",
    "5ef099434875a9c9178db4c6d058b829f9b0619aaf9258ee38dec848acc216b9",
  ],
  "linux-arm64": [
    "uv-aarch64-unknown-linux-gnu.tar.gz",
    "8c02faed8eca1fba99194a9ee56c4795ff78d894bb28559cc2898257d7a88fef",
  ],
};
const windows = process.platform === "win32";

const run = (command, args, env) =>
  new Promise((done, fail) => {
    const child = spawn(command, args, {
      env: { ...process.env, ...env },
      stdio: ["ignore", "ignore", "inherit"],
      windowsHide: true,
    });
    child.on("error", fail);
    child.on("exit", (code) =>
      code === 0 ? done() : fail(new Error(`a step ended with ${code}`)),
    );
  });
const find = (folder, name) =>
  readdirSync(folder, { recursive: true })
    .map((entry) => join(folder, String(entry)))
    .find((path) => path.endsWith(name));

async function install(home) {
  const file = FILES[`${process.platform}-${process.arch}`];
  if (!file) throw new Error("there is no version for this computer");
  console.log("Setting up web search in the background. Only once.");
  const uvHome = join(home, "uv");
  await getArchive(
    `https://github.com/astral-sh/uv/releases/download/${UV}/${file[0]}`,
    uvHome,
    { sha256: file[1] },
  );
  const uv = find(uvHome, windows ? "uv.exe" : "/uv");
  const top = `searxng-${COMMIT}`;
  // The rest of the archive has file names that Windows cannot store.
  await getArchive(
    `https://codeload.github.com/searxng/searxng/${windows ? "zip" : "tar.gz"}/${COMMIT}`,
    home,
    {
      only: ["searx", "requirements.txt", "LICENSE"].map((x) => `${top}/${x}`),
    },
  );
  const env = {
    UV_PYTHON_INSTALL_DIR: join(home, "python"),
    UV_CACHE_DIR: join(home, "cache"),
  };
  const place = join(home, "env");
  await run(
    uv,
    ["venv", "-q", "--clear", "--python", "3.13", "--managed-python", place],
    env,
  );
  const python = pythonIn(home);
  await run(
    uv,
    [
      ...["pip", "install", "-q", "--python", python],
      ...["-r", join(home, top, "requirements.txt")],
    ],
    env,
  );
  // SearXNG asks for the Linux user name in one log message.
  if (windows)
    writeFileSync(
      join(place, "Lib", "site-packages", "pwd.py"),
      'def getpwuid(_uid):\n    raise KeyError("Windows has no users file")\n',
    );
  writeFileSync(join(home, "ready"), COMMIT);
}
const pythonIn = (home) =>
  windows
    ? join(home, "env", "Scripts", "python.exe")
    : join(home, "env", "bin", "python");

/**
 * Starts web search beside the app and returns a function that stops it.
 * The app never waits for it, and works without it.
 */
export function startSearch(root, dataDir) {
  let child = null;
  let stopped = false;
  const own = process.env.WEBCRAWLER_SEARXNG_URL?.trim();
  if (own || process.env.WEB_SEARCH === "off") return () => undefined;
  const port = process.env.WEB_SEARCH_PORT || "8899";
  const url = `http://127.0.0.1:${port}`;
  process.env.WEBCRAWLER_SEARXNG_URL = url;
  const work = async () => {
    const up = await fetch(`${url}/healthz`, {
      signal: AbortSignal.timeout(1_500),
    }).then(
      (response) => response.ok,
      () => false,
    );
    if (up) return;
    const home = join(root, "tools", `search-${COMMIT.slice(0, 8)}`);
    mkdirSync(home, { recursive: true });
    if (!existsSync(join(home, "ready"))) await install(home);
    if (stopped) return;
    const settings = join(home, "settings.yml");
    writeFileSync(
      settings,
      `use_default_settings: true
general: {instance_name: "Job web search", debug: false}
server: {bind_address: "127.0.0.1", port: ${port}, secret_key: "${randomBytes(24).toString("hex")}", limiter: false}
search: {formats: [html, json]}
`,
    );
    const log = openSync(join(dataDir, "search.log"), "w");
    child = spawn(pythonIn(home), ["-m", "searx.webapp"], {
      cwd: join(home, `searxng-${COMMIT}`),
      env: {
        ...process.env,
        SEARXNG_SETTINGS_PATH: settings,
        PYTHONUTF8: "1",
      },
      stdio: ["ignore", log, log],
      windowsHide: true,
    });
    child.on("error", () => undefined);
  };
  work().catch((error) =>
    console.error(
      `Web search is off: ${error.message}. The rest of the app works. Start the app again to retry.`,
    ),
  );
  return () => {
    stopped = true;
    child?.kill();
  };
}
