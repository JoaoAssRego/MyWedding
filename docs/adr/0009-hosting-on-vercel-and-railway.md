# 9. Hosting: the web app on Vercel, the API and Postgres on Railway

- **Status:** superseded by [ADR 0010](0010-hosting-on-vercel-and-supabase.md) on the same day: the Railway
  plan could not be subscribed to, and the system has to cost nothing to run
- **Date:** 2026-12-13

## Context

The system has to be online for two people to use, with as little operations work as
possible. João asked for Vercel. Vercel serves the web app well, but the API does not fit it:

- Vercel can run a container, but the feature is in beta and the container is stopped after
  five minutes without traffic. The daily jobs (the CDI sync and the due date digest) run
  inside Puma (ADR 0005), so they would not run.
- Vercel has no Postgres of its own in the documentation read for this decision.

`compose.production.yaml` (one machine, Caddy in front) stays a working option, but it means
renting and keeping a server.

## Decision

**Vercel serves `apps/web`; Railway runs the API container and Postgres.**

1. **One origin for the browser.** `apps/web/vercel.json` rewrites `/api/*` to the Railway
   domain. The browser only ever talks to the Vercel domain, so the session cookie stays
   first-party and ADR 0002 holds without CORS: this is Caddy's job in
   `compose.production.yaml`, done by Vercel. The destination is a literal URL in
   `vercel.json`, because that file cannot read environment variables.
2. **The production Dockerfile lives in `apps/api/Dockerfile`.** Railway builds from a folder
   of the repository and looks for a file named `Dockerfile` in it; its configuration file in
   the repository is deprecated and closed to new services. Nothing about Railway is in the
   repository besides that location.
3. **The application still does not connect as a superuser.** A managed Postgres hands out
   only a superuser and runs no init script of ours, and row level security does not apply to
   superusers (ADR 0003). The container's start command runs `db:app_role` first: with
   `DATABASE_ADMIN_URL` set, it creates (or corrects) the role named in `DATABASE_URL`, with
   `NOSUPERUSER NOBYPASSRLS`. Without that variable it does nothing, and the variable is
   removed after the first deploy. `Tenant.assert_enforceable!` still refuses to work if the
   role bypasses row level security.
4. **Railway's Hobby plan, not the free one.** Free services sleep, which would stop the
   daily jobs; Hobby services stay on.

## Consequences

- Two dashboards and two sets of settings instead of one machine. The steps are in
  `docs/curso/deploy-vercel-railway.md`.
- **Rate limits are shared.** The API sees Vercel's address, not the visitor's, as the last
  untrusted hop, so every visitor falls in the same bucket per Vercel address. For two people
  that is harmless. Before the public guest page is sent to a guest list it must be fixed:
  Vercel can add a secret header to proxied requests, and the API can then trust
  `X-Real-IP` only when the secret matches.
- The Railway domain is reachable directly, without Vercel. That exposes nothing new: the
  same authentication and origin check apply.
- `db/structure.sql` is dumped by Postgres 18 and sets `transaction_timeout`, so the server
  must be Postgres 17 or newer.
- Backups are now Railway's feature set, not a file on our disk. Until a scheduled dump
  exists, a backup is a manual `pg_dump`.
- Moving away later is cheap: the API is a plain container and the web app a static build.
