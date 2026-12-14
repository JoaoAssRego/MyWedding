# Production image of the API. Build from the repository root:
#   docker build -t my-wedding-api apps/api
#
# It lives here, next to the code it copies, so a host that builds from a
# folder of the repository (Railway, with apps/api as its root directory)
# finds it without any configuration.
#
# (The Dockerfile at the repository root is the development image: it mounts
# the source and keeps compilers around. This one copies the code in and ships
# neither.)

FROM ruby:4.0.10-slim AS base
WORKDIR /rails
ENV RAILS_ENV=production \
    BUNDLE_DEPLOYMENT=1 \
    BUNDLE_PATH=/usr/local/bundle \
    BUNDLE_WITHOUT=development:test

# libpq5 for the pg gem; postgresql-client-18 because db:prepare loads
# db/structure.sql with psql, which must not be older than the server.
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates curl libpq5 libyaml-0-2 postgresql-common \
 && /usr/share/postgresql-common/pgdg/apt.postgresql.org.sh -y \
 && apt-get install -y --no-install-recommends postgresql-client-18 \
 && rm -rf /var/lib/apt/lists/*

FROM base AS build
RUN apt-get update \
 && apt-get install -y --no-install-recommends build-essential git libpq-dev libyaml-dev \
 && rm -rf /var/lib/apt/lists/*
COPY Gemfile Gemfile.lock .ruby-version ./
RUN bundle install \
 && rm -rf "${BUNDLE_PATH}"/ruby/*/cache "${BUNDLE_PATH}"/ruby/*/bundler/gems/*/.git
COPY . .
RUN bundle exec bootsnap precompile app/ lib/ || true

FROM base
COPY --from=build /usr/local/bundle /usr/local/bundle
COPY --from=build /rails /rails

# The process never runs as root, and can write only where Rails needs to.
RUN groupadd --system --gid 1000 rails \
 && useradd rails --uid 1000 --gid 1000 --create-home --shell /bin/bash \
 && mkdir -p log tmp/pids tmp/cache \
 && chown -R rails:rails log tmp db
USER 1000:1000

# Puma listens on $PORT when the host sets one, and on 3000 otherwise.
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s --start-period=30s CMD curl -fsS "http://localhost:${PORT:-3000}/up" || exit 1
# db:app_role creates the application's database role where the host only
# hands out a superuser (it does nothing without DATABASE_ADMIN_URL).
# db:prepare creates the database on the first start and migrates on the next ones.
CMD ["sh", "-c", "bin/rails db:app_role db:prepare && exec bin/rails server -b 0.0.0.0"]
