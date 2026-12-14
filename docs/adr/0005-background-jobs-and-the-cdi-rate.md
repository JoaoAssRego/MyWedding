# 5. Solid Queue inside Puma; the CDI rate from the Central Bank with a manual fallback

- **Status:** accepted
- **Date:** 2026-12-12

## Context

Two things must happen every day without anyone asking: fetching the CDI rate used by the cash
flow projection, and e-mailing the couple about installments that are overdue or about to be
due. The deployment target is one small machine.

## Decision

- **Solid Queue**, with its tables in the application database and its supervisor running as a
  Puma plugin (`SOLID_QUEUE_IN_PUMA`). No Redis, no second process to deploy.
  `config/recurring.yml` schedules `CdiSyncJob`, `DueDigestJob` and the cleanup of expired
  sessions.
- **CDI:** `Bcb::SgsClient` reads series 12 of the Central Bank's SGS API into `cdi_rates`.
  `Reports::Cdi` answers with the rate and where it came from: `bcb`, `stale` (the last known
  value is old), `manual` (the annual rate typed in the wedding's settings) or `none`.
- A failed sync logs and returns; the projection keeps working with the fallback. The
  dashboard always says which source it used.
- **Due date digest:** one e-mail per member who opted in, at most one per wedding per day
  (`due_digests` records what was sent).

## Consequences

- Jobs and web requests share one process: a heavy job would slow requests. Today's jobs take
  milliseconds. Moving them out is a matter of running `bin/jobs` as its own service.
- The projection is an estimate built on a rate that changes; the interface shows the rate and
  its source instead of pretending to precision.
- Yield is counted on business days (`BusinessCalendar`), without national holidays. The error
  is a few days of yield per year and is documented where the calendar is defined.
