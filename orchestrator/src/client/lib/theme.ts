import { useSyncExternalStore } from "react";

export type Theme = "day" | "night";

/** index.html reads the same key before the first paint. */
const KEY = "job.theme";
const listeners = new Set<() => void>();
const root = () => document.documentElement.classList;

export const currentTheme = (): Theme =>
  root().contains("dark") ? "night" : "day";

export function setTheme(theme: Theme) {
  root().toggle("dark", theme === "night");
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    // Private windows may refuse storage. The choice then lasts for this visit.
  }
  for (const tell of listeners) tell();
}

export const useTheme = () =>
  useSyncExternalStore((tell) => {
    listeners.add(tell);
    return () => listeners.delete(tell);
  }, currentTheme);
