# 2. Authenticate with a server-side session and an httpOnly cookie

- **Status:** accepted
- **Date:** 2026-12-12

## Context

The web app is a single-page application served from the same origin as the API (Vite proxies
`/api` in development, Caddy does it in production). The data is a couple's finances, shared
by two or three people. There is no mobile client and no third-party consumer of the API.

## Decision

- Passwords are stored with `has_secure_password` (bcrypt). Login uses `authenticate_by`, which
  runs the hash even when the e-mail is unknown, so timing does not reveal which e-mails exist.
- A login creates a row in `sessions`. The browser receives a random token in an **encrypted,
  httpOnly, `SameSite=Lax`** cookie (`mw_session`, `Secure` over HTTPS); the table stores only
  the token's SHA-256 digest. JavaScript never sees a credential.
- The current wedding is a column of the session row, never a request parameter, and the
  membership is re-checked on every request: removing a member takes effect immediately.
- State-changing requests must carry an `Origin` that is the API's own or one listed in
  `WEB_ORIGIN`. Together with `SameSite=Lax` this replaces a CSRF token.
- Login, signup, invitation acceptance and the public RSVP endpoints are rate limited.
- Invitations follow the same pattern as sessions: a random token in the link, its digest in
  the table, an expiry date.

## Consequences

- Logging out, changing a password or removing a member revokes access at once: sessions are
  rows that can be deleted. A JWT would stay valid until it expired.
- Every authenticated request costs one indexed lookup in `sessions`. At this scale that is
  irrelevant.
- The API cannot be called from another origin with credentials. A future mobile app or
  public API would need a token scheme added next to this one, not instead of it.
- The invitation e-mail is sent inside the request, not through the job queue: a queued job
  would write the raw token into the jobs table.
