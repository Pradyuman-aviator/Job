/** Reads a due time out of an email, and says which time zone it used. */
const ZONES: Record<string, string> = {
  ist: "Asia/Kolkata",
  utc: "UTC",
  gmt: "UTC",
  pst: "-08:00",
  pdt: "-07:00",
  pt: "America/Los_Angeles",
  est: "-05:00",
  edt: "-04:00",
  et: "America/New_York",
  cet: "+01:00",
  cest: "+02:00",
  bst: "+01:00",
  sgt: "Asia/Singapore",
};
const MONTHS = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");

export type Due = { at: string; text: string; zone: string };

function offsetMinutes(zone: string, at: Date): number {
  const fixed = zone.match(/^([+-])(\d\d):(\d\d)$/);
  if (fixed)
    return (
      (fixed[1] === "-" ? -1 : 1) * (Number(fixed[2]) * 60 + Number(fixed[3]))
    );
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
    })
      .formatToParts(at)
      .map((part) => [part.type, Number(part.value)]),
  );
  const local = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
  );
  return Math.round(
    (local - Math.floor(at.getTime() / 60_000) * 60_000) / 60_000,
  );
}

export function readDeadline(text: string, receivedAt: string): Due | null {
  const received = new Date(receivedAt);
  const relative = text.match(
    /\b(?:with ?in|in|next|expires? (?:in|after)|valid for)\s+(?:the next\s+)?(\d{1,3})\s*(hours?|hrs?|days?|minutes?|mins?)\b/i,
  );
  const due =
    /\b(?:by|before|until|till|due|deadline|expires?|closes?|complete|valid)\b/i;
  if (relative && due.test(text)) {
    const amount = Number(relative[1]);
    const unit = /^h/i.test(relative[2])
      ? 3_600_000
      : /^d/i.test(relative[2])
        ? 86_400_000
        : 60_000;
    return {
      at: new Date(received.getTime() + amount * unit).toISOString(),
      text: relative[0],
      zone: "counted from when the email arrived",
    };
  }
  const month = "(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*";
  const clock = String.raw`(\d{1,2})(?::(\d{2}))?\s*(am|pm)?`;
  const date = new RegExp(
    String.raw`\b(?:(\d{1,2})(?:st|nd|rd|th)?\s+${month}|${month}\s+(\d{1,2})(?:st|nd|rd|th)?)\b,?\s*(20\d\d)?`,
    "gi",
  );
  for (const match of text.matchAll(date)) {
    const around = text.slice(
      Math.max(0, match.index - 90),
      match.index + match[0].length + 45,
    );
    if (!due.test(around)) continue;
    const day = Number(match[1] ?? match[4]);
    const monthIndex = MONTHS.indexOf(
      (match[2] ?? match[3]).toLowerCase().slice(0, 3),
    );
    let year = match[5] ? Number(match[5]) : received.getUTCFullYear();
    if (!match[5] && Date.UTC(year, monthIndex, day + 1) < received.getTime())
      year += 1;
    const after = text.slice(
      match.index + match[0].length,
      match.index + match[0].length + 45,
    );
    const before = text.slice(Math.max(0, match.index - 40), match.index);
    const time =
      after.match(
        new RegExp(String.raw`^[\s,]*(?:at|by|,)?\s*${clock}(?=\s|\W|$)`, "i"),
      ) ??
      before.match(
        new RegExp(
          String.raw`${clock}\s*(?:\(?[a-z]{2,4}\)?)?\s*(?:on|,)?\s*$`,
          "i",
        ),
      );
    const hasTime = Boolean(time && (time[2] || time[3]));
    let hour = hasTime ? Number(time?.[1]) : 23;
    const minute = hasTime ? Number(time?.[2] ?? 0) : 59;
    if (hasTime && /pm/i.test(time?.[3] ?? "") && hour < 12) hour += 12;
    if (hasTime && /am/i.test(time?.[3] ?? "") && hour === 12) hour = 0;
    const named = `${before} ${after}`.match(
      /\b(ist|utc|gmt|pst|pdt|pt|est|edt|et|cet|cest|bst|sgt)\b/i,
    )?.[1];
    const zone = ZONES[named?.toLowerCase() ?? "ist"];
    const wall = Date.UTC(year, monthIndex, day, hour, minute);
    const at = new Date(wall - offsetMinutes(zone, new Date(wall)) * 60_000);
    return {
      at: at.toISOString(),
      text: around.replace(/\s+/g, " ").trim(),
      zone: `${named ? named.toUpperCase() : "IST, because none was written"}${hasTime ? "" : ", end of day assumed"}`,
    };
  }
  return null;
}
