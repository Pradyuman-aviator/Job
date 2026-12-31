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
