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
    text = plain(text).replace(/\s+/g, " ").trim();
    const url = links.find(
      ({ url, rect: [left, bottom, right, top] }) =>
        /^https?:/i.test(url) &&
        y + height * 0.3 >= bottom &&
        y + height * 0.3 <= top &&
        left < end &&
        right > parts[0].x,
    )?.url;
    const link = url ? ` <${url}>` : "";
    if (BULLET.test(text)) {
      out.push(`• ${text.replace(BULLET, "")}${link}`);
      bullet = { x: parts[0].x, y, height };
    } else if (
      bullet &&
      parts[0].x > bullet.x + bullet.height * 0.3 &&
      bullet.y - y > 0 &&
      bullet.y - y < bullet.height * 2.2
    ) {
      const before = out.pop() ?? "";
      const known = before.match(/ <[^<>\s]+>$/)?.[0] ?? "";
      const start = known ? before.slice(0, -known.length) : before;
      out.push(`${start} ${text}${known || link}`);
      bullet = { x: bullet.x, y, height: bullet.height };
    } else {
      out.push(text + link);
      bullet = null;
    }
  }
  return out;
}

async function readPdf(file: File): Promise<string> {
  const { getDocument, GlobalWorkerOptions } = await import("pdfjs-dist");
  GlobalWorkerOptions.workerSrc = new URL(
    "pdfjs-dist/build/pdf.worker.mjs",
    import.meta.url,
  ).toString();
  const task = getDocument({ data: await file.arrayBuffer() });
  try {
    const pdf = await task.promise.catch(() => {
      throw new Error(
        "This PDF could not be opened. It may be damaged or have a password.",
      );
    });
    if (pdf.numPages > MAX_PAGES)
      throw new Error(`Choose a resume of ${MAX_PAGES} pages or fewer.`);
    const lines: string[] = [];
    for (let number = 1; number <= pdf.numPages; number += 1) {
      const page = await pdf.getPage(number);
      const { items } = await page.getTextContent();
      const notes = await page.getAnnotations();
      lines.push(
        ...pageLines(
          items.flatMap((item) =>
            "str" in item
              ? [
                  {
                    str: item.str,
                    x: item.transform[4],
                    y: item.transform[5],
                    width: item.width,
                    height: item.height || Math.abs(item.transform[3]),
                  },
                ]
              : [],
          ),
          notes.flatMap((note) =>
            note.url ? [{ url: note.url, rect: note.rect }] : [],
          ),
        ),
      );
    }
    if (lines.join("").length < 40)
      throw new Error(
        "This PDF is a picture, so it has no text to read. Export it again from Word, Overleaf or Google Docs, or paste the text.",
      );
    return lines.join("\n");
  } finally {
    await task.destroy();
  }
}

export async function readResumeFile(file: File): Promise<string> {
  const kind = file.name.toLowerCase().match(/\.(pdf|tex|txt|md)$/)?.[1];
  if (!kind) throw new Error("Choose a PDF, .tex, .txt or .md file.");
  if (file.size > MAX_BYTES)
    throw new Error("Choose a file smaller than 10 MB.");
  return kind === "pdf" ? readPdf(file) : file.text();
}
