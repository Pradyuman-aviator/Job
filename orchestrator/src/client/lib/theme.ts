import { useSyncExternalStore } from "react";

export type Theme = "day" | "night";

/** index.html reads the same key before the first paint. */
const KEY = "job.theme";
const listeners = new Set<() => void>();
const root = () => document.documentElement.classList;

