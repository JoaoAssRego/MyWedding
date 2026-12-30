# 15. The contract at the centre: one page for contracts and vendors

- **Status:** accepted
- **Date:** 2026-12-29

## Context

The budget, the vendors and the contracts had a page each. They describe the same thing from
three sides: how much a category may cost, who does the job, and for how much it was closed.
Finding out who was behind a committed amount meant visiting all three.

A first version joined everything by category on the budget page. It was long, and what matters
day to day, the contract and its next payment, was buried inside each category. The couple
rejected it, and three more layouts of the same idea, and chose one led by the contract.

Vendors still being compared had nowhere to put what they asked, other than free-text notes,
so a quote could not be set against the budget.

## Decision

- **`/contratos` shows one card per contract**, ordered by the next due date: vendor and
  contact, total, a bar cut into the installments, the next payment, whose form opens right there, and how the category
  stands against its budget. The vendor list is gone, and `/fornecedores` redirects here.
- **Planning stays on `/orcamento`**, reached from "Editar orçamento" on that page. It left the
  menu; the "Contratos" item stays highlighted there. `/contratos/:id` did not change.
- **Not everything in the budget becomes a contract.** The section "Sem contrato" lists the
  budgeted categories without one, and the vendors who were only quoted. It is a statement and
  not a to-do list: no warning, no "still", no progress towards a contract. Only a registered
  vendor offers "Fechar contrato".
- **What is late is read from the due date**, not from the installment's status: one that is
  late and partly paid is still late. The rules are pure functions in
  `apps/web/src/lib/contracts.ts` and `vendors.ts`.
- **A vendor has one optional quote**, `vendors.quoted_cents`: `NULL` when there is none, and a
  `CHECK` keeps it above zero. It is one current figure, with no history.
- **A quote is not a commitment.** No report reads it: it is not part of the committed amount,
  the totals or the dashboard.
- **A quote is compared with what is left of the category's budget**, not with the whole of
  it, because part may already be contracted. Without a budget there is no comparison.
- **The API keeps its resources.** The page joins five reads and waits for all of them, so a
  list that failed to load is never shown as an empty one.

## Consequences

- The migration only adds a nullable column, so the previous web version keeps working
  against the new API during a deploy, and rolling it back loses only the quotes.
- A budget line is not linked to a contract, only its category is. In a category that has a
  contract, a line that will never have one is not listed under "Sem contrato"; it shows only
  as money still free. Telling them apart would need a link from the contract to the line.
- A vendor with two contracts has two cards.
- `GET /contracts` returns every installment, and the page loads it each time. That is fine for
  the dozens of contracts of a wedding.
- The quote stays on the vendor after the contract is signed, but it is only shown while there
  is none. Several quotes per vendor would need a table of their own.
