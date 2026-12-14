import { describe, expect, it } from "vitest";
import { daysBetween, formatDate, formatLongDate, formatMonth, formatShortDate, todayISO } from "./dates";

describe("dates", () => {
  it("formats a calendar day without shifting it across time zones", () => {
    expect(formatDate("2027-01-01")).toBe("01/01/2027");
    expect(formatLongDate("2027-10-09")).toBe("9 de outubro de 2027");
  });

  it("shows a dash for a missing date", () => {
    expect(formatDate(null)).toBe("—");
  });

  it("leaves the year out of short dates in the current year", () => {
    expect(formatShortDate("2027-03-05", "2027-01-15")).toBe("5 mar");
    expect(formatShortDate("2028-03-05", "2027-01-15")).toBe("5 mar 2028");
  });

  it("labels a month", () => {
    expect(formatMonth("2027-02-01")).toBe("fev/27");
  });

  it("counts whole days, across a daylight saving change too", () => {
    expect(daysBetween("2027-01-15", "2027-10-09")).toBe(267);
    expect(daysBetween("2027-01-15", "2027-01-10")).toBe(-5);
  });

  it("writes today as the local calendar day", () => {
    expect(todayISO(new Date(2027, 0, 5, 23, 30))).toBe("2027-01-05");
  });
});
