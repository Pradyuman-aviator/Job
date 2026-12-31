// @vitest-environment node
import type { Server } from "node:http";
import type { RawOpening } from "@server/agent/feeds";
import type { EvaluatedOpening, TodayBrief } from "@shared/agent-types";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { startServer, stopServer } from "./test-utils";

const LONG =
  "You will build Python services on Kubernetes with our platform team in Bengaluru. ".repeat(
    6,
  );
