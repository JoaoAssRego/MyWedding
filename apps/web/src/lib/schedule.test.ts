import { describe, expect, it } from "vitest";
import { addMonths, evenSchedule, scheduleWithDownPayment, splitEvenly } from "./schedule";

describe("splitEvenly", () => {
  it("gives the leftover cents to the first installments", () => {
    expect(splitEvenly(10000, 3)).toEqual([3334, 3333, 3333]);
    expect(splitEvenly(10001, 3)).toEqual([3334, 3334, 3333]);
  });

  it("always adds up to the total", () => {
    for (const [total, count] of [[1750000, 10], [99999, 7], [5, 5], [100, 3]] as const) {
      expect(splitEvenly(total, count).reduce((sum, cents) => sum + cents, 0)).toBe(total);
    }
  });
});

describe("addMonths", () => {
  it("keeps the day of the month", () => {
    expect(addMonths("2027-01-10", 1)).toBe("2027-02-10");
    expect(addMonths("2027-11-10", 3)).toBe("2028-02-10");
  });

  it("clamps to the end of a shorter month", () => {
    expect(addMonths("2027-01-31", 1)).toBe("2027-02-28");
    expect(addMonths("2028-01-31", 1)).toBe("2028-02-29");
  });
});

describe("evenSchedule", () => {
  it("computes each date from the first, so a clamp does not drift", () => {
    const entries = evenSchedule(30000, 3, "2027-01-31", 1);
    expect(entries.map((entry) => entry.due_on)).toEqual(["2027-01-31", "2027-02-28", "2027-03-31"]);
    expect(entries.map((entry) => entry.number)).toEqual([1, 2, 3]);
  });
});

describe("scheduleWithDownPayment", () => {
  it("puts the down payment first and splits only what is left", () => {
    const entries = scheduleWithDownPayment(1750000, { cents: 500000, dueOn: "2026-12-15" }, 3, "2027-01-10", 1);
    expect(entries).toEqual([
      { number: 1, amount_cents: 500000, due_on: "2026-12-15" },
      { number: 2, amount_cents: 416667, due_on: "2027-01-10" },
      { number: 3, amount_cents: 416667, due_on: "2027-02-10" },
      { number: 4, amount_cents: 416666, due_on: "2027-03-10" },
    ]);
  });

  it("always adds up to the total", () => {
    const entries = scheduleWithDownPayment(1750000, { cents: 123457, dueOn: "2026-12-15" }, 27, "2027-01-10", 1);
    expect(entries).toHaveLength(28);
    expect(entries.reduce((sum, entry) => sum + entry.amount_cents, 0)).toBe(1750000);
  });
});
