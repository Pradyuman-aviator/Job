/** Reads a resume file in the browser. The file itself is never uploaded. */

export type Piece = {
  str: string;
  /** Left edge, baseline, width and font height, in page units. */
  x: number;
  y: number;
  width: number;
  height: number;
};
