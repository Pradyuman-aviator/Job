// One command to run the app: installs, builds and migrates only when needed.
import { spawn, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  statSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { startSearch } from "./search.mjs";
import { findTypst } from "./typst.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const app = join(root, "orchestrator");
const port = process.env.PORT || "3001";
const url = `http://localhost:${port}`;
const major = Number(process.versions.node.split(".")[0]);
if (major !== 22) {
  console.error(`This app needs Node 22. You have ${process.version}.`);
  process.exit(1);
}

const run = (what, command, args, options = {}) => {
  console.log(what);
  const { status } = spawnSync(command, args, {
    cwd: app,
    stdio: ["ignore", "ignore", "inherit"],
    env: process.env,
    ...options,
  });
  if (status !== 0) {
    console.error(`Stopped: "${what}" failed.`);
    process.exit(1);
  }
};
const openBrowser = () => {
  if (process.env.NO_BROWSER) return;
  if (process.platform === "win32")
    spawnSync("cmd", ["/c", "start", "", url], { stdio: "ignore" });
  else
    spawnSync(process.platform === "darwin" ? "open" : "xdg-open", [url], {
      stdio: "ignore",
    });
};
const isUp = () =>
  fetch(`${url}/health`)
    .then((response) => response.ok)
    .catch(() => false);

if (await isUp()) {
  console.log(`Already running at ${url}`);
  openBrowser();
  process.exit(0);
}

process.env.DATA_DIR ||= join(root, "data");
process.env.NODE_ENV = "production";
process.env.PORT = port;
// The local model is the default everywhere. Your own choice in .env or in
// Settings always wins.
const saved = [join(root, ".env"), join(app, ".env")]
  .filter(existsSync)
  .map((path) => readFileSync(path, "utf8"))
  .join("\n");
if (!process.env.LLM_PROVIDER && !/^\s*LLM_PROVIDER\s*=\s*\S/m.test(saved)) {
  process.env.LLM_PROVIDER = "ollama";
  process.env.MODEL ||= process.env.AGENT_MODEL || "qwen3.5:4b";
}
mkdirSync(process.env.DATA_DIR, { recursive: true });

if (!existsSync(join(root, "node_modules")))
  run(
    "Installing packages. The first time takes a few minutes.",
    "npm",
    ["ci"],
    {
      cwd: root,
      shell: true,
      env: { ...process.env, NODE_ENV: "development" },
    },
  );

const newest = (path) => {
  const stat = statSync(path);
  if (!stat.isDirectory()) return stat.mtimeMs;
  return Math.max(
    0,
    ...readdirSync(path).map((name) => newest(join(path, name))),
  );
};
const built = join(app, "dist", "client", "index.html");
const sources = [
  "src/client",
  "src/components",
  "src/lib",
  "src/index.css",
  "public",
  "index.html",
  "../shared/src",
];
if (
  !existsSync(built) ||
  sources.some(
    (path) =>
      existsSync(join(app, path)) &&
      newest(join(app, path)) > statSync(built).mtimeMs,
  )
)
  run("Building the screens. This takes about a minute.", process.execPath, [
    join(root, "node_modules", "vite", "bin", "vite.js"),
    "build",
    "--logLevel",
    "error",
  ]);
run("Checking the database.", process.execPath, [
  "--import",
  "tsx",
  "src/server/db/migrate.ts",
]);

const typst = await findTypst(root);
if (typst) process.env.TYPST_BIN = typst;
const stopSearch = startSearch(root, process.env.DATA_DIR);

const log = join(process.env.DATA_DIR, "server.log");
console.log("Starting.");
const server = spawn(
  process.execPath,
  ["--import", "tsx", "src/server/index.ts"],
  {
    cwd: app,
    env: process.env,
    stdio: ["ignore", openSync(log, "w"), openSync(log, "a")],
  },
);
server.on("exit", (code) => {
  stopSearch();
  if (code) console.error(`The app stopped. The reason is in ${log}`);
  process.exit(code ?? 0);
});
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"])
  process.on(signal, () => {
    stopSearch();
    server.kill();
  });

// One check at a time: overlapping ones each opened a browser tab.
while (!(await isUp())) await new Promise((next) => setTimeout(next, 700));
console.log(`Running at ${url}. Keep this window open. Close it to stop.`);
openBrowser();
