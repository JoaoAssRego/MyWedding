import { describe, expect, it } from "vitest";
import { addMonths, evenSchedule, splitEvenly } from "./schedule";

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
