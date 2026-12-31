/**
 * Checks each sentence of a draft against confirmed proof. A number has to
 * appear in one proof item; it cannot be assembled from several.
 */
import type { ClaimFinding, ProofItem } from "@shared/agent-types";
import { skillsIn } from "./fit";
import { sentences } from "./text";

const COMMON = new Set(
  "the and for that with from this have was were are your you our its into not but has had his her their them they which when while then than also each only over under about after before where what who how can will would like more most some any all new one two per via using used use work worked working role team teams company software engineer engineering intern internship project projects built build made added add fixed fix".split(
    " ",
  ),
);
const words = (text: string) =>
  new Set(
    (text.toLowerCase().match(/[a-z][a-z0-9+#.-]{2,}/g) ?? [])
      .map((word) => word.replace(/[.-]+$/, "").replace(/(?:ing|ed|es|s)$/, ""))
      .filter((word) => word.length > 2 && !COMMON.has(word)),
  );
const numbers = (text: string) =>
  (
    text.match(
      /(?<![\w#/])\d[\d,]*(?:\.\d+)?\s*(?:%|percent\b|x\b|×|ms\b|k\b|m\b)?/gi,
    ) ?? []
  )
    .map((value) =>
      value
        .toLowerCase()
        .replace(/[,\s]/g, "")
        .replace("percent", "%")
        .replace("×", "x"),
    )
    .filter((value) => !/^20[1-3]\d$/.test(value));

const CLAIM =
  /\b(I|my|we)\b[^.]{0,80}\b(built|made|wrote|authored|led|managed|reduced|improved|increased|cut|optimi[sz]ed|shipped|designed|created|implemented|developed|fixed|added|merged|deployed|launched|won|ranked|achieved|contributed|scaled|trained|know|experienced?|expert|proficient|worked)\b/i;

export function checkClaims(
  draft: string,
  proof: ProofItem[],
  listed: string[],
  /** Words that name the job, such as its title and ID, are not claims. */
  jobWords: string[] = [],
): ClaimFinding[] {
  const confirmed = proof.filter((item) => item.status === "confirmed");
  const proven = new Set([
    ...listed,
    ...confirmed.flatMap((item) => item.skills),
  ]);
  return sentences(draft).flatMap((sentence): ClaimFinding[] => {
    const figures = numbers(
      jobWords.reduce((text, word) => text.replaceAll(word, " "), sentence),
    );
    const isClaim = CLAIM.test(sentence);
    if (!isClaim && figures.length === 0) return [];
    const mine = words(sentence);
    const overlap = (item: ProofItem) =>
      [...words(`${item.group} ${item.text}`)].filter((word) => mine.has(word))
        .length;
    const hasFigures = (item: ProofItem) => {
      const known = numbers(`${item.group} ${item.text}`);
      return figures.every((figure) => known.includes(figure));
    };
    const best = (items: ProofItem[]) =>
      items
        .map((item) => ({ item, score: overlap(item) }))
        .sort((a, b) => b.score - a.score)[0];
    const bad = (reason: string, proofId: string | null = null) => [
      { sentence, ok: false, reason, proofId },
    ];

    const blocked = best(
      proof.filter((item) => item.status === "blocked" && hasFigures(item)),
    );
    if (figures.length > 0) {
      const match = best(confirmed.filter(hasFigures));
      if (!match || match.score < 2) {
        if (blocked && blocked.score >= 2)
          return bad("You blocked this claim.", blocked.item.id);
        return bad(`No confirmed proof contains ${figures.join(", ")}.`);
      }
      return [supported(sentence, match.item)];
    }
    const missing = skillsIn(sentence).filter((skill) => !proven.has(skill));
    if (missing.length > 0)
      return bad(`No confirmed proof for ${missing.join(", ")}.`);
    const match = best(confirmed);
    if (!match || match.score < 2)
      return bad("No confirmed proof matches this sentence.");
    return [supported(sentence, match.item)];
  });
}

function supported(sentence: string, item: ProofItem): ClaimFinding {
  return item.linkStatus === "broken"
    ? {
        sentence,
        ok: true,
        reason: "Supported, but its link is dead. Send it without the link.",
        proofId: item.id,
      }
    : {
        sentence,
        ok: true,
        reason: "Matches your confirmed proof.",
        proofId: item.id,
      };
}
