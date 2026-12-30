import type { Contract, Installment } from "./types";

/** The installment to pay next: the earliest one still owing something. */
export function nextInstallment(contract: Contract): Installment | null {
  const open = contract.installments.filter((installment) => installment.remaining_cents > 0);
  return open.reduce<Installment | null>(
    (next, installment) =>
      next === null || installment.due_on < next.due_on || (installment.due_on === next.due_on && installment.number < next.number) ? installment : next,
    null,
  );
}

export type DueState = "paid" | "late" | "today" | "upcoming";

/** Read from the dates and not from the status: a late installment partly paid is still late. */
export function dueState(installment: Installment, today: string): DueState {
  if (installment.remaining_cents <= 0) return "paid";
  if (installment.due_on < today) return "late";
  return installment.due_on === today ? "today" : "upcoming";
}

/** What has to be paid first comes first; settled contracts go last. */
export function byNextDue(contracts: Contract[]): Contract[] {
  const due = new Map(contracts.map((contract) => [contract.id, nextInstallment(contract)?.due_on ?? "9999-12-31"]));
  return [...contracts].sort((a, b) => due.get(a.id)!.localeCompare(due.get(b.id)!) || a.id - b.id);
}
