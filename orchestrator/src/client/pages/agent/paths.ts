const PATHS =
  /^\/(?:$|(?:openings|questions|applications|inbox|proof|people|coach|sources)(?:\/|$))/;

/** JobOps keeps its own board at /applications/in-progress. */
export const isAgentPath = (path: string) =>
  PATHS.test(path) && !path.startsWith("/applications/in-progress");
