import { describe, expect, it } from "vitest";
import { byNextDue, dueState, nextInstallment } from "./contracts";
import type { Contract, Installment } from "./types";

const TODAY = "2026-12-29";

function installment(number: number, dueOn: string, remaining: number): Installment {
  return { id: number, contract_id: 1, number, amount_cents: 100, paid_cents: 100 - remaining, remaining_cents: remaining, due_on: dueOn, status: "pending" };
}

function contract(id: number, installments: Installment[]): Contract {
  return {
    id,
    vendor_id: id,
    vendor_name: "",
    category_id: 1,
    category_name: "",
    description: "",
    total_cents: 0,
    paid_cents: 0,
    outstanding_cents: 0,
    signed_on: null,
    notes: null,
    next_due_on: null,
    installments,
  };
}

describe("nextInstallment", () => {
  it("is the earliest one still owing, whatever the order of the list", () => {
    const list = [installment(3, "2027-03-01", 100), installment(1, "2026-10-01", 0), installment(2, "2027-01-01", 40)];
    expect(nextInstallment(contract(1, list))?.number).toBe(2);
  });

  it("is null when everything is paid", () => {
    expect(nextInstallment(contract(1, [installment(1, "2026-10-01", 0)]))).toBeNull();
  });
});

describe("dueState", () => {
  it("tells late, today and upcoming apart", () => {
    expect(dueState(installment(1, "2026-12-28", 100), TODAY)).toBe("late");
    expect(dueState(installment(1, TODAY, 100), TODAY)).toBe("today");
    expect(dueState(installment(1, "2026-12-30", 100), TODAY)).toBe("upcoming");
  });

  it("keeps a late installment late after a partial payment, and settles it when nothing is left", () => {
    expect(dueState(installment(1, "2026-12-24", 50), TODAY)).toBe("late");
    expect(dueState(installment(1, "2026-12-24", 0), TODAY)).toBe("paid");
  });
});

describe("byNextDue", () => {
  it("puts the late first and the settled last, without touching the list it got", () => {
    const settled = contract(1, [installment(1, "2026-01-01", 0)]);
    const later = contract(2, [installment(1, "2027-02-01", 100)]);
    const late = contract(3, [installment(1, "2026-12-24", 100)]);
    const input = [settled, later, late];
    expect(byNextDue(input).map((item) => item.id)).toEqual([3, 2, 1]);
    expect(input.map((item) => item.id)).toEqual([1, 2, 3]);
  });
});
