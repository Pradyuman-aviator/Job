/**
 * The local model. It decides whether it needs the web and, when it does,
 * calls the WebCrawler tools over MCP. Nothing personal is sent to it here,
 * because a page it reads could try to make it pass that on in a link.
 */
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { logger } from "@infra/logger";
import { sanitizeUnknown } from "@infra/sanitize";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

