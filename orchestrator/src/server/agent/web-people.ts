/**
 * People found by searching the whole web, through your own search engine.
 * LinkedIn itself is never opened: only the title and lines that a search
 * engine already shows are read, and the link is for you.
 */
import { normalizeName } from "./text";

export type Hit = { title: string; url: string; snippet: string };
export type WebSearch = (query: string) => Promise<Hit[]>;
export type WebPerson = {
  name: string;
  about: string;
  why: string;
  hook: string;
  source: { label: string; url: string };
  score: number;
};
