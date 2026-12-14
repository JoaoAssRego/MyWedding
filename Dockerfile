FROM ruby:4.0.10-slim

WORKDIR /MyWedding

# postgresql-client-18 comes from the PGDG repository: Rails shells out to
# pg_dump/psql for db/structure.sql, and pg_dump refuses to dump a server
# newer than itself (the db service runs Postgres 18).
RUN apt-get update \
&& apt-get install -y --no-install-recommends \
build-essential \
ca-certificates \
curl \
git \
libpq-dev \
libyaml-dev \
postgresql-common \
&& /usr/share/postgresql-common/pgdg/apt.postgresql.org.sh -y \
&& apt-get install -y --no-install-recommends postgresql-client-18 \
&& rm -rf /var/lib/apt/lists/*
