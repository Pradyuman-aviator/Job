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

