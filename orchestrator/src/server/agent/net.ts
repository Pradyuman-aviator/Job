/** Outbound requests: public addresses only, no cookies, no personal data. */
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

const HEADERS = {
  "user-agent": "Mozilla/5.0 (compatible; job-agent/1.0; personal use)",
  accept: "application/json, text/html;q=0.9, */*;q=0.5",
};
