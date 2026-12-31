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
const plain = (text: string) =>
  text.replace(/[ﬀ-ﬄ]/g, (mark) => LIGATURES[mark] ?? mark);

/**
 * Rebuilds the lines of a page from its loose pieces of text. A bullet that
 * wraps becomes one line again, and a link is kept as <url> at the end.
 */
export function pageLines(pieces: Piece[], links: PageLink[] = []): string[] {
  const lines: Line[] = [];
  for (const piece of pieces) {
    if (!piece.str.trim()) continue;
    const last = lines.at(-1);
    const line =
      last &&
      Math.abs(last.y - piece.y) < Math.max(last.height, piece.height) * 0.45
        ? last
        : undefined;
    if (line) {
      line.pieces.push(piece);
      line.height = Math.max(line.height, piece.height);
    } else lines.push({ y: piece.y, height: piece.height, pieces: [piece] });
  }

  const out: string[] = [];
  let bullet: Pick<Piece, "x" | "y" | "height"> | null = null;
  for (const { y, height, pieces: parts } of lines) {
    parts.sort((a, b) => a.x - b.x);
    let text = "";
    let end = parts[0].x;
    for (const part of parts) {
      const gap = part.x - end;
      // A wide gap is a date or place pushed to the other side of the page.
      if (text && gap > height * 2 && !BULLET.test(text)) text += ", ";
      else if (text && gap > height * 0.12) text += " ";
      text += part.str;
      end = part.x + part.width;
    }
