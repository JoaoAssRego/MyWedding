# Production image of the web app: the built files served by Caddy, which also
# forwards /api to the Rails container. One origin for both means the session
# cookie needs no CORS and no cross-site exception.
#
#   docker build -f docker/web.Dockerfile -t my-wedding-web .

FROM node:24-slim AS build
WORKDIR /web
RUN corepack enable
COPY apps/web/package.json apps/web/pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY apps/web ./
RUN pnpm build

FROM caddy:2.10-alpine
COPY docker/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /web/dist /srv
