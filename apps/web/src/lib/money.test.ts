import { describe, expect, it } from "vitest";
import { bpsToInput, centsToInput, formatCents, formatWholeReais, parseBps, parseCents, percentOf } from "./money";

describe("parseCents", () => {
  it("reads the Brazilian format", () => {
    expect(parseCents("1.234,56")).toBe(123456);
    expect(parseCents("R$ 17.500,00")).toBe(1750000);
  });

  it("reads a dot as decimal separator when it is followed by two digits", () => {
    expect(parseCents("1234.56")).toBe(123456);
  });

  it("treats a number without decimals as whole reais", () => {
    expect(parseCents("1234")).toBe(123400);
    expect(parseCents("1.234")).toBe(123400);
  });

  it("pads a single decimal digit", () => {
    expect(parseCents("12,5")).toBe(1250);
  });

  it("keeps the sign", () => {
    expect(parseCents("-50,00")).toBe(-5000);
  });

  it("never produces the float error of 0.1 + 0.2", () => {
    expect(parseCents("0,10")! + parseCents("0,20")!).toBe(30);
  });

  it("returns null for empty text and for text that is not an amount", () => {
    expect(parseCents("")).toBeNull();
    expect(parseCents("   ")).toBeNull();
    expect(parseCents("abc")).toBeNull();
  });
});

describe("centsToInput", () => {
  it("writes cents back in the format parseCents reads", () => {
    for (const cents of [0, 5, 99, 100, 123456, 1750000, 2850001, -5000]) {
      expect(parseCents(centsToInput(cents))).toBe(cents);
    }
  });

  it("groups thousands and always shows two decimals", () => {
    expect(centsToInput(1750000)).toBe("17.500,00");
    expect(centsToInput(5)).toBe("0,05");
  });

  it("is empty for a missing value", () => {
    expect(centsToInput(null)).toBe("");
  });
});

describe("formatCents", () => {
  it("formats as Brazilian currency", () => {
    expect(formatCents(1750000).replace(/\s/g, " ")).toBe("R$ 17.500,00");
    expect(formatCents(-5000).replace(/\s/g, " ")).toBe("-R$ 50,00");
  });
});

describe("formatWholeReais", () => {
  it("rounds to the real", () => {
    expect(formatWholeReais(1750000).replace(/\s/g, " ")).toBe("R$ 17.500");
    expect(formatWholeReais(356249).replace(/\s/g, " ")).toBe("R$ 3.562");
    expect(formatWholeReais(356251).replace(/\s/g, " ")).toBe("R$ 3.563");
  });
});

describe("percentOf", () => {
  it("is clamped between 0 and 100", () => {
    expect(percentOf(50, 200)).toBe(25);
    expect(percentOf(300, 200)).toBe(100);
    expect(percentOf(-10, 200)).toBe(0);
  });

  it("does not divide by zero", () => {
    expect(percentOf(0, 0)).toBe(0);
    expect(percentOf(10, 0)).toBe(100);
  });
});

describe("rates in basis points", () => {
  it("reads a percentage typed by a person", () => {
    expect(parseBps("110")).toBe(11000);
    expect(parseBps("12,5")).toBe(1250);
    expect(parseBps("0")).toBe(0);
  });

  it("refuses what is not a rate the API takes", () => {
    expect(parseBps("")).toBeNull();
    expect(parseBps("-5")).toBeNull();
    expect(parseBps("1001")).toBeNull();
  });

  it("writes basis points back the way they were typed", () => {
    expect(bpsToInput(11000)).toBe("110");
    expect(bpsToInput(1250)).toBe("12,5");
    expect(bpsToInput(1205)).toBe("12,05");
  });
});
