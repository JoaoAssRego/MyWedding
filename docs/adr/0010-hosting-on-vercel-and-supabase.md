# 10. Hosting at no cost: everything on Vercel, the database on Supabase

- **Status:** accepted
- **Date:** 2026-12-13
- **Supersedes:** [ADR 0009](0009-hosting-on-vercel-and-railway.md)

## Context

ADR 0009 put the API and Postgres on Railway's paid plan because the API wanted a process that
never stops. João could not subscribe to it and set a harder constraint: **the system must
cost nothing to run.** Two people will use it.

What the free plans offer, read from the providers' documentation on this date:

- **Vercel, Hobby plan.** Runs a container (beta, on every plan) from a `Dockerfile.vercel`,
  but stops it after five minutes without traffic and pauses it between requests, so nothing
  can run in the background. Includes 4 hours of active CPU a month; past the limit the
  project is paused, not billed. Cron jobs call a URL of the deployment, each at most once a
  day on this plan, at some point within the hour asked for.
- **Supabase, Free plan.** A Postgres that does not sleep between requests, 500 MB, plus 1 GB
  of file storage that speaks the S3 protocol. The project is paused after a week without
  activity. The `postgres` role it hands out is not a superuser but bypasses row level
  security. On this plan the direct connection is IPv6 only; the shared pooler is IPv4.

Considered and left out: Neon (a good free Postgres, but no file storage, and it suspends
after five minutes idle), Render (a free container that takes about a minute to wake, and a
free Postgres that expires after 30 days), and Vercel's multi-service projects (beta, with
documentation that contradicts itself).

## Decision

**Two Vercel projects from this repository, `apps/web` and `apps/api`, and a Supabase project
for Postgres and for attachments.**

1. **One origin for the browser**, as before: `apps/web/vercel.json` rewrites `/api/*` to the
   API project's domain, so the session cookie stays first-party (ADR 0002).
2. **The daily jobs become URLs.** `Api::CronController` exposes `GET /api/cron/:task`
   (`cdi_sync`, `due_digest`, `cleanup`), and `apps/api/vercel.json` schedules them. The caller
   proves itself with `CRON_SECRET` in the `Authorization` header, which is what Vercel sends;
   without the variable the endpoints answer 404. The jobs are the same classes Solid Queue
   runs on a machine that stays up (`config/recurring.yml`), and they were already safe to run
   twice. Solid Queue stays out of Puma on Vercel.
3. **The container starts once and writes nothing.** The image is `apps/api/Dockerfile.vercel`.
   It starts Puma directly, and the server creates or migrates the database as it boots
   (`config/initializers/prepare_database.rb`) instead of running `db:prepare` in a second
   Rails process: a start happens on every visit after an idle period, so its length is part
   of the product.
4. **The application still does not connect as the administrator.** `db:app_role` now also
   handles an administrator that is not a superuser, a login behind a pooler
   (`role.project`), and a database that already exists: there the role gets the right to
   create tables in the `public` schema and nothing more, not even `CREATEDB`.
   `Tenant.assert_enforceable!` still refuses a role that bypasses row level security.
5. **The application lives in Supabase's `postgres` database**, through the pooler in session
   mode: prepared statements, advisory locks and `psql` loading `db/structure.sql` all work
   there unchanged.

## Consequences

- **Slow first visit.** After five idle minutes the next request waits for the container:
  between 4 and 9 seconds measured locally, unknown on Vercel.
- **A monthly CPU allowance.** Going over it pauses the site until it is resumed by hand.
  Expected to be far away for two people; not measured.
- **The daily jobs run at an approximate time**, and are not retried: a failed CDI sync is
  made up by the next day's, and a digest that was not sent is not sent later.
- **Rate limits are weaker.** The counters live in the process's memory, which is lost at
  every stop, and behind Vercel's proxy every visitor shares one bucket. Harmless for two
  people; to be fixed before the public guest page goes to a guest list.
- **The tables sit in the schema Supabase's Data API serves.** They are created by the
  application's role, to which Supabase's API roles have no grant, and the tenant tables force
  row level security. The deploy guide still turns the Data API off and checks the grants.
- **No automatic backup** on Supabase's free plan. Until a scheduled dump exists, a backup is
  a manual `pg_dump`.
- **Not verified on the real platforms.** The image was run locally the way Vercel is
  documented to run it (read-only filesystem, a port given by the host) against a Postgres
  whose administrator has Supabase's documented attributes. The pooler, Vercel's cron and the
  S3 endpoint were not exercised.
- `compose.production.yaml` remains the single-machine alternative and builds the same image.
