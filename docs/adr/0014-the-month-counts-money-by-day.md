# 14. The month counts money on the day it moves, as one calendar

- **Status:** accepted
- **Date:** 2026-12-29
- **Changes:** what the monthly report adds up, in [ADR 0012](0012-monthly-bills-as-rules.md)

## Context

The couple's money was spread over four screens: the monthly control, the installments, the
payments and the bank statements. Answering "what did we pay last month, what is due now, what
comes next?" meant visiting all of them. They asked for one place, shaped as a calendar, with
every payment on its day, and chose the "month as a grid" out of three designs.

`Reports::Monthly` could not feed it. It counted what *falls due* in a month, so an installment
paid in January but due in December counted as December's, and a payment with no installment
(the fitting of a dress) counted nowhere.

## Decision

- **Money belongs to the day it moves.** What was paid sits on the day it was paid; what is
  open sits on the day it falls due. The month is the sum of its days, so every total on the
  page can be checked by adding up what the grid shows.
- **An installment counts only for what is left of it; the payment counts for the rest.** One
  payment is one entry, whether it settles one installment, several, part of one, or none. The
  two are never both counted.
- **The rule lives in one place**, `Reports::Monthly`, and feeds the totals, the categories,
  the twelve-month outlook and the dashboard's "this month", which therefore always agree.
- **The report returns the entries, not a grid.** `bills`, `installments`, `payments` and
  `statement_lines` keep the shapes they have elsewhere in the API. Placing them on days and
  filtering by wedding or home is presentation, done in the browser by `lib/calendar.ts`.
- **A pending bank line shows on its day and is never added up.** It is a question, not money:
  it counts once it becomes a payment or meets one. Suggestions cost two queries per line, so
  the report leaves them out and the page asks for one day (`GET /statement_lines?posted_on=`).
- **What is late is reported by due day** (`overdue`), the current month included, so the page
  can point at the day.
- **Installments, Payments and Statements are gone as screens.** Everything they did is done
  from the day or from "Adicionar". Their addresses redirect to `/mensal`.

## Consequences

- A bill due in December and paid in January leaves December. The entry says when it was due,
  but December's total gets smaller than what December "cost". The page answers "where did the
  money go, and when", not "what did each month cost".
- When everything is paid in the month it falls due and through an installment, the totals are
  the same as before.
- There is no longer one list with every installment or every payment, nor a filter by account.
  Installments are listed by contract. `GET /installments` and `GET /payments` stay in the API.
- A deposit or a withdrawal recorded on an account by hand is not on the calendar: only bills,
  installments, payments and pending bank lines are.
- A bank line can be a payment of the wedding, a bill of the house or a plain movement of the
  account. The three are written down and reconciled in one step. The bill was missing at first
  and came with the first real statement: a card invoice had nowhere to go (`POST
  /statement_lines/:id/pay_bill`).
- The shape of `overdue` changed, so a page loaded before a deploy fails to draw the month
  until it is reloaded. The window is the time between the API and the web deploys.
