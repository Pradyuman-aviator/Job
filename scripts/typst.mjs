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

