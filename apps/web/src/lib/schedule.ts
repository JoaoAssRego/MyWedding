// A preview of what the API will do with a schedule. The API is the one that
// writes installments (Contracts::Schedule); this mirrors its two rules so the
// form can show the result before saving:
//
//   - cents: the remainder goes to the first installments (Money#split);
//   - dates: each one is the first date plus N months, clamped to the end of
//     shorter months (Ruby's Date#>>), always computed from the first.

export interface ScheduleEntry {
  number: number;
  amount_cents: number;
  due_on: string;
}

export const MAX_INSTALLMENTS = 120;

export function splitEvenly(totalCents: number, count: number): number[] {
  const base = Math.floor(totalCents / count);
  const remainder = totalCents - base * count;
  return Array.from({ length: count }, (_, index) => base + (index < remainder ? 1 : 0));
}

/** "2027-01-31" + 1 month -> "2027-02-28". */
export function addMonths(iso: string, months: number): string {
  const [year = 0, month = 1, day = 1] = iso.split("-").map(Number);
  const index = year * 12 + (month - 1) + months;
  const targetYear = Math.floor(index / 12);
  const targetMonth = index - targetYear * 12;
  const lastDay = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${targetYear}-${pad(targetMonth + 1)}-${pad(Math.min(day, lastDay))}`;
}

export function evenSchedule(totalCents: number, count: number, firstDueOn: string, intervalMonths: number): ScheduleEntry[] {
  return splitEvenly(totalCents, count).map((amount, index) => ({
    number: index + 1,
    amount_cents: amount,
    due_on: addMonths(firstDueOn, index * intervalMonths),
  }));
}

/**
 * A down payment on its own date, then the rest of the total in equal parts.
 * The API has no notion of a down payment: these entries are sent as an
 * explicit list, and the down payment becomes installment 1.
 */
export function scheduleWithDownPayment(
  totalCents: number,
  downPayment: { cents: number; dueOn: string },
  count: number,
  firstDueOn: string,
  intervalMonths: number,
): ScheduleEntry[] {
  const rest = evenSchedule(totalCents - downPayment.cents, count, firstDueOn, intervalMonths);
  return [
    { number: 1, amount_cents: downPayment.cents, due_on: downPayment.dueOn },
    ...rest.map((entry) => ({ ...entry, number: entry.number + 1 })),
  ];
}
