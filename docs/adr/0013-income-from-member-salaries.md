# 13. The monthly income is the couple's salaries plus other income

- **Status:** accepted
- **Date:** 2026-12-18
- **Changes:** the "income is one number" part of [ADR 0012](0012-monthly-bills-as-rules.md)

## Context

ADR 0012 made the monthly income a single figure of the wedding, edited by an owner. The two
people getting married are both owners of their wedding, and each wants to record their own
current salary, instead of one of them adding both up and typing the sum. People invited to
help (a parent, a planner) are members, not owners, and their pay is not the couple's income.

## Decision

- **A salary belongs to a membership** (`memberships.monthly_salary_cents`): it is per
  wedding, and it leaves with the person when they are removed. It is the current net salary;
  there is no history, so a change applies to every month, past ones included.
- **Only owners have a salary.** A `CHECK` (`role = 'owner' OR monthly_salary_cents IS NULL`)
  and a validation enforce it. Demoting an owner to member erases their salary.
- **Each owner changes only their own salary**, through `PATCH /members/:id` on their own
  membership. Anyone else gets `403`.
- **The single number stays, as other income.** `weddings.monthly_income_cents` was renamed to
  `other_income_cents` (rent, freelance work), keeping its value. Owners edit it through
  `PATCH /wedding`, as before.
- **The income of the month is derived:** `Wedding#monthly_income_cents` adds the owners'
  salaries to the other income, and is `nil` when none of them was given. `Reports::Monthly`
  and the dashboard read it as they read the column before, so neither changed.
- **Salaries are visible to owners only.** `Serialize.membership(membership, viewer:)` adds
  `monthly_salary_cents` when the viewer is an owner. Members see the total income on the
  monthly page and nothing person by person.

## Consequences

- The couple's income is the sum of what each one says, and neither can overwrite the other's
  figure. Each still sees the other's salary.
- The column rename is not backwards compatible: during a deploy, a web bundle older than the
  API sends `monthly_income_cents`, which the API now ignores. The window is the time between
  the two Vercel deploys, and the only form affected is the income dialog.
- Rolling the migration back restores `monthly_income_cents` with the other income in it;
  the salaries are lost.
- Without history, a raise rewrites the leftover of past months on the monthly page. A salary
  with a start month is the natural next step if that is missed, and so is the bonus or
  thirteenth salary already noted in ADR 0012.
