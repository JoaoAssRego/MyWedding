import { describe, expect, it } from "vitest";
import { byDay, entryState, gridDays, monthEntries, sumEntries } from "./calendar";
import type { BillItem, Installment, MonthlyReport, Payment, StatementLine } from "./types";

const TODAY = "2026-12-15";

function bill(attributes: Partial<BillItem>): BillItem {
  return {
    bill_id: 1, description: "Aluguel", category: "housing", recurrence: "monthly", month: "2026-12-01", due_on: "2026-12-05",
    expected_cents: 240000, amount_cents: 240000, paid_on: null, status: "pending", account_id: null, account_name: null, ...attributes,
  };
}

function installment(attributes: Partial<Installment>): Installment {
  return {
    id: 7, contract_id: 3, number: 2, amount_cents: 240000, paid_cents: 120000, remaining_cents: 120000, due_on: "2026-12-10", status: "overdue",
    contract: { id: 3, description: "Foto e vídeo", vendor_id: 4, vendor_name: "Gauss Fotografia" }, ...attributes,
  };
}

function payment(attributes: Partial<Payment>): Payment {
  return {
    id: 9, account_id: 1, account_name: "Conta", vendor_id: null, vendor_name: null, category_id: null, category_name: null, paid_on: "2026-12-09",
    amount_cents: 120000, payment_method: "pix", description: null, notes: null, allocated_cents: 120000, unallocated_cents: 0, reconciled: false,
    allocations: [
      {
        id: 1, installment_id: 7, amount_cents: 120000, installment_number: 2, installment_due_on: "2026-12-10", contract_id: 3,
        contract_description: "Foto e vídeo", vendor_name: "Gauss Fotografia",
      },
    ],
    ...attributes,
  };
}

const line: StatementLine = {
  id: 5, statement_import_id: 1, account_id: 1, posted_on: "2026-12-09", amount_cents: -120000, description: "PIX GAUSS", state: "pending",
  payment_id: null, account_entry_id: null,
};

type Contents = Pick<MonthlyReport, "bills" | "installments" | "payments" | "statement_lines">;
const report: Contents = {
  bills: [bill({ paid_on: "2026-12-04", status: "paid" }), bill({ bill_id: 2, description: "Internet", due_on: "2026-12-15", amount_cents: 11990 })],
  installments: [installment({})],
  payments: [payment({})],
  statement_lines: [line],
};

describe("gridDays", () => {
  it("covers the month in whole weeks from Sunday", () => {
    const days = gridDays("2026-12");
    expect(days[0]).toBe("2026-11-29");
    expect(days.at(-1)).toBe("2027-01-02");
    expect(days).toHaveLength(35);
  });

  it("takes as many weeks as the month needs, and no more", () => {
    expect(gridDays("2026-02")).toHaveLength(28); // starts on a Sunday, ends on a Saturday
    expect(gridDays("2027-05")).toHaveLength(42); // starts on a Saturday
  });
});

describe("monthEntries", () => {
  it("puts what was paid on the day it was paid and what is open on the day it falls due", () => {
    const days = byDay(monthEntries(report));
    expect([...days.keys()]).toEqual(["2026-12-04", "2026-12-09", "2026-12-10", "2026-12-15"]);
    expect(days.get("2026-12-09")?.map((entry) => entry.kind)).toEqual(["payment", "line"]);
  });

  it("counts an installment paid in part for what is left of it", () => {
    const entry = monthEntries(report).find((item) => item.kind === "installment");
    expect(entry?.cents).toBe(120000);
  });

  it("filters by who the money is for and always keeps the bank lines", () => {
    expect(monthEntries(report, "home").map((entry) => entry.title)).toEqual(["Aluguel", "PIX GAUSS", "Internet"]);
    expect(monthEntries(report, "wedding").map((entry) => entry.kind)).toEqual(["payment", "line", "installment"]);
  });

  it("names a payment after the vendor, or after what was written when there is none", () => {
    const loose = payment({ allocations: [], allocated_cents: 0, unallocated_cents: 38000, description: "Prova do vestido", category_name: "Trajes" });
    const [named, unnamed] = monthEntries({ ...report, bills: [], installments: [], statement_lines: [], payments: [payment({}), loose] });
    expect([named?.title, named?.detail]).toEqual(["Gauss Fotografia", "Foto e vídeo · parcela 2"]);
    expect([unnamed?.title, unnamed?.detail]).toEqual(["Prova do vestido", "Gasto avulso em Trajes"]);
  });
});

describe("sumEntries", () => {
  it("adds what left and what is to leave, never the bank lines", () => {
    expect(sumEntries(monthEntries(report), TODAY)).toEqual({ paid: 360000, open: 131990 });
    expect(sumEntries(monthEntries(report, "home"), TODAY)).toEqual({ paid: 240000, open: 11990 });
  });
});

describe("entryState", () => {
  const stateOf = (contents: Partial<Contents>) =>
    monthEntries({ bills: [], installments: [], payments: [], statement_lines: [], ...contents }).map((entry) => entryState(entry, TODAY));

  it("tells late, today and still to come apart by the due day", () => {
    const due = (due_on: string) => installment({ due_on });
    expect(stateOf({ installments: [due("2026-12-14"), due("2026-12-15"), due("2026-12-16")] })).toEqual(["late", "today", "due"]);
  });

  it("does not call late a bill the month did not have", () => {
    expect(stateOf({ bills: [bill({ amount_cents: 0, status: "skipped" })] })).toEqual(["skipped"]);
  });

  it("keeps what was paid as paid, even past its due day", () => {
    expect(stateOf({ bills: [bill({ paid_on: "2026-12-08", status: "paid" })], payments: [payment({})] })).toEqual(["paid", "paid"]);
  });
});
