// @vitest-environment node
import { describe, expect, it } from "vitest";
import { meetsPay, statedPay } from "./pay";

describe("the pay filter", () => {
  it("compares the top of a stated range", () => {
    const pay = statedPay("Stipend: ₹30,000 - ₹50,000 per month.");
    expect(pay).toEqual({ stipend: { low: 30_000, high: 50_000 }, ctc: null });
    expect(meetsPay(pay, "stipend", 50_000)).toBe("yes");
    expect(meetsPay(pay, "stipend", 50_001)).toBe("no");
  });

  it("does not turn a stipend into a yearly salary", () => {
    const pay = statedPay("Stipend: ₹90,000 per month.");
    expect(meetsPay(pay, "ctc", 100_000)).toBe("unstated");
  });

  it("reads lakhs a year", () => {
    const pay = statedPay("CTC: ₹12 - ₹18 LPA.");
    expect(meetsPay(pay, "ctc", 1_500_000)).toBe("yes");
    expect(meetsPay(pay, "ctc", 2_000_000)).toBe("no");
  });

  it("says so when there is no pay, or only foreign pay", () => {
    for (const text of ["Competitive pay.", "Salary: $120,000 a year."])
      expect(meetsPay(statedPay(text), "ctc", 0)).toBe("unstated");
  });
});
