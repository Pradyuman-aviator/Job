/** Reads a resume file in the browser. The file itself is never uploaded. */

export type Piece = {
  str: string;
  /** Left edge, baseline, width and font height, in page units. */
  x: number;
  y: number;
  width: number;
  height: number;
};
export type PageLink = { url: string; rect: number[] };
type Line = { y: number; height: number; pieces: Piece[] };

const MAX_BYTES = 10 * 1024 * 1024;
const MAX_PAGES = 10;
const BULLET = /^[•●○■▪▫◦‣∙·∗\uf0b7\uf0a7]\s*/;
const LIGATURES: Record<string, string> = {
  ﬀ: "ff",
  ﬁ: "fi",
  ﬂ: "fl",
  ﬃ: "ffi",
  ﬄ: "ffl",
};
