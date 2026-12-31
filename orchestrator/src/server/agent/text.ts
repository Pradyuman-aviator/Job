/** Small text helpers. Job text is untrusted data and is never executed. */

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  rsquo: "’",
  lsquo: "‘",
  ldquo: "“",
  rdquo: "”",
  ndash: "–",
  mdash: "—",
  bull: "•",
  hellip: "…",
};

export function decodeEntities(value: string): string {
  return value.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, code: string) => {
    if (code[0] === "#") {
      const point =
        code[1]?.toLowerCase() === "x"
          ? Number.parseInt(code.slice(2), 16)
          : Number.parseInt(code.slice(1), 10);
      return Number.isFinite(point) && point > 0 && point < 0x110000
        ? String.fromCodePoint(point)
        : " ";
    }
    return ENTITIES[code.toLowerCase()] ?? match;
  });
}

export function htmlToText(html: string): string {
  // Some boards return HTML that is itself entity-encoded.
  const source = /&lt;\/?[a-z]/i.test(html) ? decodeEntities(html) : html;
  return decodeEntities(
    source
      .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
      .replace(/<li[^>]*>/gi, "\n- ")
      .replace(/<\/?(p|div|br|ul|ol|h[1-6]|tr|table|section)[^>]*>/gi, "\n")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/[^\S\n]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** The sentence or line around a match, trimmed so it can be shown as proof. */
export function excerptAt(text: string, index: number, length: number): string {
  let start = index;
  while (start > 0 && index - start < 110 && !/[\n.;]/.test(text[start - 1]))
    start -= 1;
  let end = index + length;
  while (end < text.length && end - index - length < 130) {
    if (text[end] === "\n" || text[end] === ";") break;
    if (text[end] === "." && /\s|$/.test(text[end + 1] ?? " ")) break;
    end += 1;
  }
  return text
    .slice(start, end)
    .replace(/^[\s\-•*]+/, "")
    .trim();
}

export function normalizeName(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(
      /\b(pvt|private|ltd|limited|inc|llc|corp|corporation|technologies|technology|labs?|india|software|solutions)\b/g,
      " ",
    )
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** "Rubrik Job Board" and "Gusto, Inc." are board names, not what people say. */
export function cleanEmployer(value: string): string {
  const short = value
    .replace(/\s+(?:job board|careers?|jobs)$/i, "")
    .replace(
      /(?:,\s*|\s+)(?:inc|llc|(?:software )?(?:private limited|pvt\.? ltd)|ltd|limited)\.?$/i,
      "",
    )
    .trim();
  return short || value.trim();
}

export function normalizeTitle(value: string): string {
  return value
    .toLowerCase()
    .replace(/\([^)]*\)|\[[^\]]*\]/g, " ")
    .replace(/[^a-z0-9+#]+/g, " ")
    .trim();
}

export function sentences(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+|\n+/)
    .map((part) => part.trim())
    .filter(Boolean);
}
