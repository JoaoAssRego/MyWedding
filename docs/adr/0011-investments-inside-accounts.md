# 11. An investment is a position inside an account, with its own ledger

- **Status:** accepted
- **Date:** 2026-12-14

## Context

Until now an account could be of kind `investment`, and yield settings and the monthly
contribution were columns of the account. That mixes two things: where the money sits (a bank,
a broker) and what part of it is put to work (a CDB, a "caixinha", a fund). A checking account
with R$ 4,000 in cash and R$ 33,000 in a CDB was either one number, hiding the split, or two
accounts, one of them invented. The couple asked to register the account with its balance and
keep the investment as a separate thing that lives inside it.

## Decision

- **An account is where money is.** Kinds are `checking`, `savings`, `brokerage` and `cash`.
  Its balance is cash only and is computed as before ([ADR 0004](0004-money-installments-and-allocations.md)):
  the last checked balance plus what moved after it.
- **An investment belongs to one account** (`investments`). It carries what used to be on the
  account: kind of yield, rate and monthly contribution. Cash and invested amounts never
  overlap; the account's total is the sum of the two, and the API returns both
  (`balance_cents`, `invested_cents`).
- **An investment's value is a ledger, not a snapshot** (`investment_entries`): deposits and
  withdrawals are positive amounts, `yield` is signed. The value is the sum of the entries.
  "Update the value" records the difference to what the bank shows as a `yield` entry, so the
  history says how much was put in and how much was earned. The value can never go below
  zero; `Investments::Ledger` checks it under a row lock.
- **A deposit or withdrawal may go through the account.** It then writes the opposite
  `AccountEntry` ("Aplicação em X" / "Resgate de X") in the same transaction, linked by
  `investment_entries.account_entry_id`. The amount already invested when the investment is
  registered does not: that money was never in the account's cash.
- **A managed account entry is changed where it was made.** An entry created by an investment
  movement (or by a bill, [ADR 0012](0012-monthly-bills-as-rules.md)) cannot be edited or
  deleted through `/account_entries`; the API answers `409 managed_entry`.
- **An investment that moved account cash cannot be deleted** until those movements are undone;
  it can be archived. One that only has internal entries is deleted with them.
- **The cash flow projection works on holdings**: each account's cash (no yield, no
  contribution) and each active investment (its yield and contribution). On a tie, cash is
  spent before an investment is redeemed.

### Migration

Existing accounts with a yield or a monthly contribution get one investment with the account's
name, kind `other`, carrying those settings and no entries: the account's balance stays where
it was, as cash, and the couple moves it with a deposit. Kind `investment` becomes `brokerage`.
The migration runs wedding by wedding, setting `app.current_wedding_id`, because row level
security hides every row from a session without a tenant ([ADR 0003](0003-tenant-isolation-with-row-level-security.md)).
Rolling back restores the columns with their defaults; it does not copy the settings back.

## Consequences

- The dashboard can say how much is in cash and how much is invested, per account and in
  total, and the projection only applies yield to what actually yields.
- Two ways of knowing a number now coexist: account cash starts from a checked balance,
  an investment's value from its ledger. The reason is that an investment has few movements
  and the earned amount is worth keeping; a checking account has too many to record.
- The same-day rule of checked balances is more visible: a deposit into an investment dated on
  or before the account's checked balance does not change the account's cash, because that
  balance already includes it. The form warns about it; the rule itself is still an open
  product decision.
- Investments have no maturity date or liquidity rule yet. The projection assumes any of them
  can be redeemed in the month the cash runs out.
