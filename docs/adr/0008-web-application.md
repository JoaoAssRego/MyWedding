# 8. A React single-page app on the API's origin

- **Status:** accepted
- **Date:** 2026-12-12

## Context

ADR 0001 kept the frontend as React + Vite + TypeScript consuming the API over JSON, without
shared types.

## Decision

- **React 19, react-router, TanStack Query, Tailwind CSS 4, Recharts**, built with Vite and
  managed with pnpm. The interface is in Brazilian Portuguese.
- **One origin.** In development Vite proxies `/api` to the Rails container; in production
  Caddy serves the built files and proxies `/api`. The session cookie therefore needs no CORS.
- **One file calls `fetch`** (`src/lib/api.ts`) and one file declares the API's shapes
  (`src/lib/types.ts`), written by hand against `Serialize`.
- **After any write, every cached query is invalidated.** Almost every figure on screen is
  derived from others; choosing which caches to refresh is where wrong totals come from.
- **UI components are written in the repository** (`src/components/ui`), in the shadcn style,
  on top of Radix primitives where focus management matters (dialogs). No generator is run.
- Pages are loaded on demand, so the public guest page does not download the application.
- **TypeScript is pinned to 6.x**: `typescript-eslint` does not support the 7.0 compiler yet.

## Consequences

- `types.ts` can drift from the API. The mitigation today is that both live in one repository
  and change together; an OpenAPI description generated from the API remains the candidate
  fix (ADR 0001).
- Invalidating everything costs a few extra requests per write. At this scale it is invisible.
- There are unit tests for the money, date and schedule logic. There is no browser test suite
  yet; the critical flows were checked by hand.
