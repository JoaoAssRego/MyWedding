# 12. Monthly bills are rules; a month only has a row when it differs

- **Status:** accepted
- **Changed by:** [ADR 0014](0014-the-month-counts-money-by-day.md), on what a month adds up
- **Date:** 2026-12-14

## Context

The product answered "will the money be there for the wedding?" but not "will this month
close?". The couple pays rent, utilities, a card invoice and a car loan out of the same income
that feeds the wedding savings, and asked for a place to see the expected spending of each
month, from bills and contracts, as a financial dashboard.

## Decision

- **A bill is a rule** (`bills`): description, category (a fixed list), usual amount,
  recurrence (`once`, `monthly`, `yearly`), first due date and an optional end date.
  `BillSchedule`, pure code, says on which day a bill falls due in a given month. A day that
  the month does not have moves to its last day.
- **Occurrences are computed, not stored.** A row in `bill_occurrences` exists only for a
  month that differs from the rule: another amount, or paid. Amount zero means "did not happen
  this month". Setting a month back to unpaid with the usual amount deletes its row. There is
  no job creating next month's rows, and changing the rule changes every month that has no row
  of its own.
- **Paying may name an account.** The payment then becomes a withdrawal on that account,
  linked by `bill_occurrences.account_entry_id`, so the balance and the statement
  reconciliation see it. Undoing the payment removes the withdrawal.
- **Income is one number**, `weddings.monthly_income_cents`, edited by the owner. It is what
  the month is compared against; `null` means the page shows spending without a leftover.
  *Superseded on 2026-12-18 by [ADR 0013](0013-income-from-member-salaries.md): the income is
  now each owner's salary plus the other income.*
- **The monthly report** (`Reports::Monthly`, `GET /reports/monthly?month=YYYY-MM`) joins the
  bills of the month with the wedding installments that fall due in it: totals (expected,
  paid, remaining, leftover), a breakdown by category with the wedding as one line, what stayed
  open in the twelve months before the current one, and the expected spending of the next
  twelve months. The dashboard shows the current month's totals.

## Consequences

- Nothing has to run for a month to exist, and a bill registered today already shows in every
  future month of the outlook.
- A bill deleted takes its months with it, including the paid ones, so past totals change. To
  stop a bill and keep its history, set its end date. Withdrawals already written on an
  account stay.
- General bills do **not** enter the wedding cash flow projection. That projection starts from
  the savings and the monthly contributions, which are already what is left after the bills;
  counting the bills again would subtract them twice. The two views meet only on the monthly
  page, through the income.
- Income as a single figure ignores months with a bonus or a thirteenth salary. A per-month
  override, like the one bills have, is the natural next step if it is missed.
- Bills are not in the due date e-mail digest yet; only wedding installments are.
