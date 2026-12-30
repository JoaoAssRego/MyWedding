// The month as a calendar: which days are on the grid, what sits on each one
// and how much it adds up to. Pure, so the rules are tested without a screen.
//
// Money sits on the day it moves: what was paid, on the day it was paid; what
// is open, on the day it falls due (docs/adr/0014). The API already chooses
// what belongs to the month; here it only finds its day.

import { addDays, lastDayOfMonth, weekday } from "./dates";
import { BILL_CATEGORIES } from "./labels";
import type { BillItem, Installment, MonthlyReport, Payment, StatementLine } from "./types";

export type Scope = "wedding" | "home";
export type ScopeFilter = "all" | Scope;

interface Base {
  key: string;
  /** The day it sits on. */
  on: string;
  title: string;
  detail: string;
  /** Always positive, except for a bank line, which keeps the bank's sign. */
  cents: number;
}

export type Entry =
  | (Base & { kind: "bill"; scope: "home"; bill: BillItem })
  | (Base & { kind: "installment"; scope: "wedding"; installment: Installment })
  | (Base & { kind: "payment"; scope: "wedding"; payment: Payment })
  /** What the bank says, with no owner until somebody decides: it is never added up. */
  | (Base & { kind: "line"; scope: null; line: StatementLine });

export type EntryState = "paid" | "due" | "today" | "late" | "skipped" | "line";

/** Every day of the grid, in whole weeks from Sunday to Saturday. */
export function gridDays(month: string): string[] {
  const first = `${month}-01`;
  const last = lastDayOfMonth(month);
  const start = addDays(first, -weekday(first));
  const end = addDays(last, 6 - weekday(last));
  const days: string[] = [];
  for (let day = start; day <= end; day = addDays(day, 1)) days.push(day);
  return days;
}

function billEntry(bill: BillItem): Entry {
  return {
    kind: "bill",
    scope: "home",
    key: `bill-${bill.bill_id}-${bill.month}`,
    on: bill.paid_on ?? bill.due_on,
    title: bill.description,
    detail: BILL_CATEGORIES[bill.category],
    cents: bill.amount_cents,
    bill,
  };
}

function installmentEntry(installment: Installment): Entry {
  return {
    kind: "installment",
    scope: "wedding",
    key: `installment-${installment.id}`,
    on: installment.due_on,
    title: installment.contract?.vendor_name ?? "Contrato",
    detail: [installment.contract?.description, `parcela ${installment.number}`].filter(Boolean).join(" · "),
    cents: installment.remaining_cents,
    installment,
  };
}

/** "Jantar · parcela 2 e gasto avulso": what a payment was for. */
function paymentDetail(payment: Payment, title: string): string {
  const settled = payment.allocations.map((item) => `${item.contract_description} · parcela ${item.installment_number}`);
  if (payment.unallocated_cents > 0) settled.push(payment.category_name ? `gasto avulso em ${payment.category_name}` : "gasto avulso");
  const what = settled.join(", ");
  const text = payment.description && payment.description !== title ? `${payment.description} · ${what}` : what;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function paymentEntry(payment: Payment): Entry {
  const title = payment.vendor_name ?? payment.allocations[0]?.vendor_name ?? payment.description ?? "Gasto avulso";
  return {
    kind: "payment",
    scope: "wedding",
    key: `payment-${payment.id}`,
    on: payment.paid_on,
    title,
    detail: paymentDetail(payment, title),
    cents: payment.amount_cents,
    payment,
  };
}

function lineEntry(line: StatementLine): Entry {
  return {
    kind: "line",
    scope: null,
    key: `line-${line.id}`,
    on: line.posted_on,
    title: line.description ?? "Sem descrição",
    detail: "Linha do extrato",
    cents: line.amount_cents,
    line,
  };
}

/** What the filter lets through. A bank line has no owner yet, so it always shows. */
export function visible(entry: Entry, filter: ScopeFilter): boolean {
  return filter === "all" || entry.scope === null || entry.scope === filter;
}

type Contents = Pick<MonthlyReport, "bills" | "installments" | "payments" | "statement_lines">;

/** The month's entries under the filter, in the order of the days. */
export function monthEntries(report: Contents, filter: ScopeFilter = "all"): Entry[] {
  return [
    ...report.payments.map(paymentEntry),
    ...report.installments.map(installmentEntry),
    ...report.bills.map(billEntry),
    ...report.statement_lines.map(lineEntry),
  ]
    .filter((entry) => visible(entry, filter))
    .sort((a, b) => a.on.localeCompare(b.on));
}

export function byDay(entries: Entry[]): Map<string, Entry[]> {
  const days = new Map<string, Entry[]>();
  for (const entry of entries) days.set(entry.on, [...(days.get(entry.on) ?? []), entry]);
  return days;
}

export function entryState(entry: Entry, today: string): EntryState {
  if (entry.kind === "line") return "line";
  if (entry.kind === "payment") return "paid";
  if (entry.kind === "bill") {
    if (entry.bill.status === "paid") return "paid";
    if (entry.bill.status === "skipped") return "skipped";
  }
  if (entry.on < today) return "late";
  return entry.on === today ? "today" : "due";
}

export interface Sums {
  paid: number;
  open: number;
}

/** What left and what is still to leave. Bank lines are not counted. */
export function sumEntries(entries: Entry[], today: string): Sums {
  const sums = { paid: 0, open: 0 };
  for (const entry of entries) {
    if (entry.kind === "line") continue;
    if (entryState(entry, today) === "paid") sums.paid += entry.cents;
    else sums.open += entry.cents;
  }
  return sums;
}
