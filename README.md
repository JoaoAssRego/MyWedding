# MyWedding

A wedding finance planner: contracts, installments, payments and savings in one place, so a
couple can answer the only question that really matters while planning a wedding —

> **Does the money we have saved, plus what we will set aside, cover every bill due before the
> wedding day?**

Most couples track this in a spreadsheet. Spreadsheets handle the arithmetic, but they cannot
tell you that a single R$ 9.000 transfer settled three different installments, that a vendor
was paid twice, or that you will run out of cash in April even though the total still looks
fine. That gap is what this project is about.

> **Status: feature complete, not yet deployed.** Every item of the [roadmap](#roadmap) is
> implemented and runs locally with Docker Compose. See [Running it](#running-it).

## Why it is built this way

This is a real tool for a real wedding, and also a deliberate exercise in modelling money
correctly. A few decisions carry most of the weight:

**Money is never a floating point number.** Every amount is stored as a `BIGINT` of cents and
handled by an immutable `Money` value object. `0.1 + 0.2 !== 0.3` is not an academic curiosity
when you are splitting R$ 28.500 into ten installments — it is a lost cent that makes a report
disagree with a bank statement.

**A payment is not an installment.** They are linked many-to-many through allocations, because
real life does not line up one to one: one PIX transfer can settle three installments, and one
installment can be settled by two partial payments. Modelling this from day one is what makes
bank statement reconciliation possible later instead of a rewrite.

**Installment status is derived, never stored.** `PENDING`, `PARTIAL`, `PAID` and `OVERDUE` are
computed from the sum of allocations against the installment amount and its due date. A status
column would be a second source of truth, and the two would drift.

**Budget, contract and payment are three different numbers.** A category shows _planned_ vs
_contracted_ vs _paid_, so the overspend is visible before it happens — not after the vendor
is hired.

**Savings tell the truth about the past and estimate the future.** Deposits and manual balance
snapshots are facts taken from the bank; yields are only projected forward, calibrated against
the real CDI series from the Brazilian Central Bank. Computing past interest from a rate would
quietly disagree with the actual statement, and a number you cannot trust is worse than no
number.

**Where the money is and what it is doing are two questions.** An account has a cash balance;
an investment is a position inside it, with a ledger of deposits, withdrawals and yield. A
deposit into an investment is one transaction that writes both sides.

**A recurring bill is a rule, not twelve rows.** The months a bill falls due are computed; a
row is written only when a month differs from the rule — paid, or with another amount.

**Tenant isolation is defence in depth.** Every business row belongs to a `wedding_id`, enforced
at three layers: the tenant is read from the authenticated session only, never from request
parameters; every query is scoped to it at the application layer; and row level security in
Postgres is the last barrier. A test proves that one tenant cannot read another's data.

The reasoning behind each choice is recorded as an ADR in [`docs/adr/`](docs/adr).

## Stack

| Layer      | Choice                                                                                         |
| ---------- | ---------------------------------------------------------------------------------------------- |
| API        | Ruby on Rails in API mode                                                                      |
| Database   | PostgreSQL, ActiveRecord for CRUD, hand-written SQL for reports                                |
| Web        | React, Vite, TypeScript, TanStack Query, React Router, Tailwind, shadcn-style components       |
| Validation | Database constraints first, ActiveRecord validations and strong parameters on top              |
| Files      | S3-compatible storage, presigned uploads (MinIO locally, R2 in production)                     |
| Jobs       | Solid Queue inside Puma: daily CDI sync and due date digest                                    |
| Tests      | Minitest on the domain and on the API against a real Postgres; Vitest on the web logic         |
| Ops        | Docker Compose for local development, GitHub Actions for CI, Caddy + containers for production |

The API was first planned in NestJS; [ADR 0001](docs/adr/0001-use-rails-for-the-api.md) records
why it moved to Rails.

## Repository layout

```
apps/
  api/     Rails API application
    app/domain/       pure business rules: Money, installment plans, projections, statement parsers
    app/models/       persistence; concerns for tenant scope, audit and money columns
    app/services/     writes that span several rows: contracts, payments, statement import
    app/queries/      hand-written SQL reports
    app/controllers/  /api/v1, one thin controller per resource
    app/serializers/  the one place that decides what leaves the server
    db/               migrations and structure.sql (policies, triggers, functions)
  web/     React + Vite application
    src/lib/          API client, types, money and date logic
    src/components/   interface building blocks
    src/pages/        one file per screen
docker/    production images and the Caddy configuration
deploy/    what a server needs besides the images
sandbox/   learning exercises (JavaScript, TypeScript, Ruby), one folder per module
docs/
  adr/     architecture decision records
  curso/   study plan (in Portuguese)
```

The `domain` folder depends on neither Rails nor the database. Business rules that can be
tested with a plain method call stay that way.

## Domain model

`Vendor` → `Contract` → `Installment` → `Payment`, with `PaymentAllocation` connecting payments
to installments. `Category` carries a `BudgetLine` for planned spend. `Account` is where the money is, with
`AccountEntry` for deposits and withdrawals and `BalanceSnapshot` for observed balances.
Payments debit an account, which is what keeps the cash flow projection honest. An
`Investment` lives inside an account and has its own ledger (`InvestmentEntry`): cash and
invested money are never the same number.

`Bill` is an expense outside the wedding (rent, a card invoice), stored as a rule; a
`BillOccurrence` exists only for a month that differs from it. Together with the payments,
the open installments and the couple's income, they make the monthly calendar, where money sits
on the day it moves.

`AuditEvent` records who changed what (append-only, enforced by a trigger). `StatementImport`
and `StatementLine` hold bank statements and their reconciliation. `Guest` backs the public
RSVP page. `User`, `Membership`, `Session` and `Invitation` handle access.

## Running it

Requirements: Docker, and Node 24 with pnpm for the web app. Ruby is not installed on the
host; it runs in the container.

```sh
docker compose up -d          # Postgres, MinIO, Mailpit and the API on http://localhost:3000
docker compose exec api bin/rails db:seed     # optional: a demo wedding
pnpm --dir apps/web install
pnpm --dir apps/web dev       # the app on http://localhost:5173
```

The seed prints nothing secret: the demo accounts and their password are at the top of
[`apps/api/db/seeds.rb`](apps/api/db/seeds.rb). E-mails sent in development (invitations, the
due date digest) land in Mailpit at <http://localhost:8025>.

> **An existing database volume needs the application role once.** The API connects as
> `my_wedding`, a role without superuser rights, because row level security does not apply to
> superusers. A fresh volume creates it by itself. On a volume from before this change, run
> `docker compose exec db psql -U postgres -f /docker-entrypoint-initdb.d/01-app-role.sql`,
> or start clean with `docker compose down -v`.

### Checks

```sh
docker compose exec api bin/rails test       # domain, models, services, API, tenant isolation
docker compose exec api bin/rubocop
docker compose exec api bin/brakeman
pnpm --dir apps/web typecheck
pnpm --dir apps/web lint
pnpm --dir apps/web test
pnpm --dir apps/web build
```

[`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs the same checks on every push.

The critical flows also run in a real browser, inside the Compose network, with
[`apps/web/e2e/smoke.mjs`](apps/web/e2e/smoke.mjs): a new couple signs up, creates a contract,
pays an installment, attaches a file, and a guest answers the invitation; then every screen is
opened on the seeded demo wedding. It is not part of CI yet.

```sh
docker compose --profile e2e run --rm e2e
```

### Production

[`compose.production.yaml`](compose.production.yaml) runs everything on one machine: Caddy
(HTTPS, the built web app and the `/api` proxy), the API and Postgres. Attachments need an
S3-compatible bucket and e-mail needs an SMTP server; [`deploy/env.example`](deploy/env.example)
lists every setting.

```sh
cp deploy/env.example deploy/.env    # fill it in
docker compose --env-file deploy/.env -f compose.production.yaml up -d --build
```

The other way, and the one chosen for the first deploy
([ADR 0010](docs/adr/0010-hosting-on-vercel-and-supabase.md)), needs no server and costs
nothing: two **Vercel** projects, one serving `apps/web` and one running the API container
from [`apps/api/Dockerfile.vercel`](apps/api/Dockerfile.vercel), and a **Supabase** project
for Postgres and attachments. The web project forwards `/api` to the API, so the browser
still sees a single origin. The API's container is stopped when idle, so the daily jobs are
called by Vercel Cron ([`apps/api/vercel.json`](apps/api/vercel.json)) instead of running
inside Puma. The steps are in
[`docs/curso/deploy-vercel-supabase.md`](docs/curso/deploy-vercel-supabase.md) (in Portuguese).

## Roadmap

- [x] Foundation — monorepo, Docker Compose, migrations, auth, tenant isolation, CI
- [x] Core finance — categories, budget, vendors, contracts, installments, payments, accounts
- [x] Reports — planned vs contracted vs paid, cash flow projection, dashboard
- [x] Attachments — contracts and receipts via presigned upload
- [x] Due date alerts — daily job and email digest
- [x] Real CDI rates from the Central Bank SGS API, with a manual rate as fallback
- [x] Audit log
- [x] Bank statement import (OFX/CSV) and reconciliation
- [x] Public guest area under `/w/:slug`
- [x] Investments kept apart from the account that holds them
- [x] Monthly spending control — recurring bills, wedding installments of the month, income
- [x] One calendar for the money — payments, installments, bills and bank lines, day by day

Not done yet: a first deploy, the browser check in CI, and a cleanup job for uploads that were
started and never finished.

## About this project

Built by [João Assunção](https://github.com/JoaoAssRego). It started as a learning project
written entirely by hand, to learn backend engineering properly: the `sandbox/` folder and the
first Rails lessons in the history are that work. In December 2026, with a real wedding
approaching, the rest of the system was written with [Claude Code](https://claude.com/claude-code)
so the tool could be used in time. The study plan in [`docs/curso/`](docs/curso/00-plano-de-estudos.md)
continues, now by reading, questioning and extending this code.

The interface is in Brazilian Portuguese; code, commits and technical documentation are in
English.
