# 4. Integer cents, derived installment status, payments allocated to installments

- **Status:** accepted
- **Date:** 2026-12-12

## Context

The product's promise is that its totals are right: planned, contracted and paid are three
different numbers, and the cash flow projection is only useful if each is exact.

## Decision

- **Money is an integer of cents**, `BIGINT` in the database, `*_cents` in JSON, and an
  immutable `Money` value object in the domain. A `Float` never holds an amount, on either
  side of the API: the web app parses typed amounts by their digits.
- **Splitting never loses a cent.** `Money#split` gives the remainder to the first
  installments; `InstallmentPlan` computes every due date from the first one, so the clamp at
  the end of short months does not drift. `Contracts::Schedule` is the only code that writes
  installments and refuses any schedule whose sum differs from the contract total.
- **Installment status is derived, never stored**: paid, overdue, partial or pending, from the
  amounts allocated and today's date. A stored status would need a daily job to stay true and
  would be wrong between runs.
- **Payments and installments are many-to-many** through `payment_allocations`: one transfer
  can settle three installments, and one installment can be settled by two payments. The part
  of a payment not allocated to any installment is a direct expense.
- The two allocation limits (not more than the payment, not more than the installment still
  owes) are enforced twice: by `Payments::Record` with the rows locked, and by the database
  trigger `enforce_allocation_limits()`.
- **Account balances are computed**: the last checked balance (`balance_snapshots`) plus
  deposits, minus withdrawals and payments since then.

## Consequences

- "Paid" for a contract is a sum over allocations. Lists that show it use one grouped query,
  not one query per row.
- A contract's schedule cannot be replaced while any of its installments has an allocation;
  the allocations must be removed first.
- Balances and projections are signed (an account can be overdrawn), so they are plain
  integers of cents; `Money` itself stays non-negative.
- The web app mirrors the split and the date rule only to preview a schedule. The API remains
  the single writer.
