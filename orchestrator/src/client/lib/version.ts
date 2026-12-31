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
  const currentVersion = getCurrentAppVersion();

  // Check cached result
  const cached = canUseStorage() ? localStorage.getItem(STORAGE_KEY) : null;
  if (cached) {
    try {
      const parsed: VersionCheckResult = JSON.parse(cached);
      const timeSinceCheck = Date.now() - parsed.lastChecked;
      if (timeSinceCheck < CHECK_INTERVAL_MS) {
        return { ...parsed, currentVersion };
      }
    } catch {
      // Invalid cache, continue to fetch
    }
  }

  try {
    const response = await fetch(
      `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`,
    );
    if (!response.ok) throw new Error("Failed to fetch");

    const data: unknown = await response.json();
    if (
      !data ||
      typeof data !== "object" ||
      typeof (data as { tag_name?: unknown }).tag_name !== "string" ||
      !(data as { tag_name: string }).tag_name.trim()
    ) {
      throw new Error("Invalid response format");
    }
    const latestVersion = parseVersion((data as { tag_name: string }).tag_name);

    const updateAvailable =
      currentVersion !== "unknown" && latestVersion !== currentVersion;

    const result: VersionCheckResult = {
      currentVersion,
      latestVersion,
      updateAvailable,
      lastChecked: Date.now(),
    };

    if (canUseStorage()) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(result));
    }
    return result;
  } catch {
    // On error, return current version with no update info
    return {
      currentVersion,
      latestVersion: null,
      updateAvailable: false,
      lastChecked: Date.now(),
    };
  }
}
