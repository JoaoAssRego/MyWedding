import { describe, expect, it } from "vitest";
import {
  addDays, addMonths, daysBetween, formatDate, formatDayTitle, formatLongDate, formatMonth, formatShortDate, isCalendarDay, lastDayOfMonth,
  monthKey, todayISO, weekday,
} from "./dates";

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

  it("walks months across the turn of the year", () => {
    expect(monthKey("2027-01-15")).toBe("2027-01");
    expect(addMonths("2027-01", 1)).toBe("2027-02");
    expect(addMonths("2027-01", -1)).toBe("2026-12");
    expect(addMonths("2026-11", 14)).toBe("2028-01");
  });

  it("finds the last day of a month, leap years included", () => {
    expect(lastDayOfMonth("2027-02")).toBe("2027-02-28");
    expect(lastDayOfMonth("2028-02")).toBe("2028-02-29");
    expect(lastDayOfMonth("2027-12")).toBe("2027-12-31");
  });

  it("walks days across months, years and a leap day", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2027-03-01", -1)).toBe("2027-02-28");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
  });

  it("knows the day of the week", () => {
    expect(weekday("2026-12-13")).toBe(0);
    expect(formatDayTitle("2026-12-15")).toBe("terça, 15 de dezembro");
  });

  it("tells a real day from a text that only looks like one", () => {
    expect(isCalendarDay("2028-02-29")).toBe(true);
    for (const text of ["2027-02-29", "2027-13-01", "2027-1-5", "ontem", ""]) expect(isCalendarDay(text)).toBe(false);
  });

  it("writes today as the local calendar day", () => {
    expect(todayISO(new Date(2027, 0, 5, 23, 30))).toBe("2027-01-05");
  });
});
