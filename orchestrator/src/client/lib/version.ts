declare const __APP_VERSION__: string;

export const GITHUB_REPO = "DaKheera47/job-ops";

export interface VersionCheckResult {
  currentVersion: string;
  latestVersion: string | null;
  updateAvailable: boolean;
  lastChecked: number;
}

/**
 * Normalize the app version into the user-facing release format.
 */
export function parseVersion(rawVersion: string): string {
  const normalized = rawVersion.trim();
  if (/^v\d+\.\d+\.\d+$/.test(normalized)) {
    return normalized;
  }
  if (/^\d+\.\d+\.\d+$/.test(normalized)) {
    return `v${normalized}`;
  }
  return normalized || "unknown";
}

export function getCurrentAppVersion(): string {
  const currentRaw =
    typeof __APP_VERSION__ !== "undefined"
      ? (__APP_VERSION__ as string)
      : "unknown";
  return parseVersion(currentRaw);
}

/**
 * This app is a private fork with no releases of its own. Asking GitHub about
 * JobOps releases would only offer an update that does not apply here.
 */
export async function checkForUpdate(): Promise<VersionCheckResult> {
  return {
    currentVersion: getCurrentAppVersion(),
    latestVersion: null,
    updateAvailable: false,
    lastChecked: Date.now(),
  };
}
