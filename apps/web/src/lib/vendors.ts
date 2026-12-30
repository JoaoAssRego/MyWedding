import type { BudgetRow, Contract, Vendor } from "./types";

/** A category, or null for the vendors without one, and who was only quoted in it. */
export interface UncontractedGroup {
  row: BudgetRow | null;
  vendors: Vendor[];
}

/**
 * What is planned or being compared outside of any contract. Not everything in
 * the budget becomes a contract, so this is a plain list and not a to-do list:
 * the budgeted categories without a contract, and the vendors without one,
 * which includes those of a category where somebody else was hired.
 */
export function uncontracted(rows: BudgetRow[], vendors: Vendor[], contracts: Contract[]): UncontractedGroup[] {
  const hired = new Set(contracts.map((contract) => contract.vendor_id));
  const free = vendors.filter((vendor) => !hired.has(vendor.id));
  const known = new Set(rows.map((row) => row.category_id));

  const groups: UncontractedGroup[] = rows
    .filter((row) => row.category_id !== null)
    .map((row) => ({ row, vendors: free.filter((vendor) => vendor.category_id === row.category_id) }))
    .filter(({ row, vendors: own }) => own.length > 0 || (row.contracts_count === 0 && row.planned_cents > 0));

  const loose = free.filter((vendor) => vendor.category_id === null || !known.has(vendor.category_id));
  return loose.length > 0 ? [...groups, { row: null, vendors: loose }] : groups;
}

/**
 * How far a quote goes beyond what is still free in the category's budget:
 * 0 when it fits, null when there is no budget to compare with. The whole
 * budget would be the wrong yardstick, since part of it may be contracted.
 */
export function quoteOverBudget(quotedCents: number, row: Pick<BudgetRow, "planned_cents" | "variance_cents">): number | null {
  if (row.planned_cents === 0) return null;
  return Math.max(0, quotedCents - Math.max(0, row.variance_cents));
}
