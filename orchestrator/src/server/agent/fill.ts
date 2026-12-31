/**
 * Fills a form in a visible Chrome window with answers you approved. It
 * never signs in, never solves a CAPTCHA and never presses Submit.
 */
import { join } from "node:path";
import { getDataDir } from "@server/config/dataDir";
import type { SavedAnswer } from "@shared/agent-types";
import type { BrowserContext, Page } from "playwright-core";
import { INTENT, readQuestion } from "./answers";

