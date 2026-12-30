import { describe, expect, it } from "vitest";
import type { BudgetRow, Contract, Vendor } from "./types";
import { quoteOverBudget, uncontracted } from "./vendors";

const MUSIC = 1;
const FLOWERS = 2;

function vendor(id: number, categoryId: number | null): Vendor {
  return {
    id,
    name: `Fornecedor ${id}`,
    category_id: categoryId,
    category_name: null,
    contact_name: null,
    phone: null,
    email: null,
    document: null,
    notes: null,
    quoted_cents: null,
  };
}

function contract(id: number, vendorId: number, categoryId: number): Contract {
  return {
    id,
    vendor_id: vendorId,
    vendor_name: `Fornecedor ${vendorId}`,
    category_id: categoryId,
    category_name: "",
    description: `Contrato ${id}`,
    total_cents: 100,
    paid_cents: 0,
    outstanding_cents: 100,
    signed_on: null,
    notes: null,
    next_due_on: null,
    installments: [],
  };
}

function row(categoryId: number | null, planned: number, contractsCount = 0): BudgetRow {
  return {
    category_id: categoryId,
    name: `Categoria ${categoryId}`,
    planned_cents: planned,
    contracted_cents: 0,
    contracts_count: contractsCount,
    paid_cents: 0,
    direct_cents: 0,
    outstanding_cents: 0,
    committed_cents: 0,
    variance_cents: planned,
  };
}

/** The groups as [category id, [vendor ids]], to compare at a glance. */
function ids(groups: ReturnType<typeof uncontracted>) {
  return groups.map((group) => [group.row?.category_id ?? null, group.vendors.map((item) => item.id)]);
}

describe("uncontracted", () => {
  it("lists a budgeted category that has no contract and no vendor", () => {
    expect(ids(uncontracted([row(MUSIC, 500)], [], []))).toEqual([[MUSIC, []]]);
  });

  it("leaves out a contracted category, and one with nothing planned", () => {
    expect(ids(uncontracted([row(MUSIC, 500, 1), row(FLOWERS, 0)], [vendor(1, MUSIC)], [contract(10, 1, MUSIC)]))).toEqual([]);
  });

  it("keeps the other vendors of a category where somebody was hired", () => {
    expect(ids(uncontracted([row(MUSIC, 500, 1)], [vendor(1, MUSIC), vendor(2, MUSIC)], [contract(10, 1, MUSIC)]))).toEqual([[MUSIC, [2]]]);
  });

  it("does not repeat a vendor hired in another category", () => {
    expect(ids(uncontracted([row(MUSIC, 0), row(FLOWERS, 500, 1)], [vendor(1, MUSIC)], [contract(10, 1, FLOWERS)]))).toEqual([]);
  });

  it("never loses a vendor: without a category, or with one the report does not know, they go last", () => {
    expect(ids(uncontracted([row(MUSIC, 500)], [vendor(1, null), vendor(2, 99)], []))).toEqual([
      [MUSIC, []],
      [null, [1, 2]],
    ]);
  });
});

describe("quoteOverBudget", () => {
  it("is zero when the quote fits, up to the last cent", () => {
    expect(quoteOverBudget(500_00, { planned_cents: 500_00, variance_cents: 500_00 })).toBe(0);
  });

  it("compares with what is still free, not with the whole budget", () => {
    expect(quoteOverBudget(300_00, { planned_cents: 500_00, variance_cents: 200_00 })).toBe(100_00);
  });

  it("does not blame the quote for what was already over budget", () => {
    expect(quoteOverBudget(300_00, { planned_cents: 500_00, variance_cents: -50_00 })).toBe(300_00);
  });

  it("has nothing to say without a budget", () => {
    expect(quoteOverBudget(300_00, { planned_cents: 0, variance_cents: 0 })).toBeNull();
  });
});
