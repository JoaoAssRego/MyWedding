# 3. Isolate weddings in three layers, the last one in Postgres

- **Status:** accepted
- **Date:** 2026-12-12

## Context

Every row belongs to one wedding. Showing one couple's contracts to another is the worst bug
this system can have, and it is the kind of bug a single forgotten `where` produces. One layer
of defence means one mistake away from a leak.

## Decision

Three layers, each able to stop a leak on its own:

1. **The wedding comes from the session only.** No endpoint accepts a `wedding_id`.
2. **Application scope.** Models include `TenantScoped`: a `default_scope` on
   `Current.wedding`, and the wedding is filled in on create. `Model.find(id)` with an id from
   another wedding raises `RecordNotFound`.
3. **Row level security.** Every tenant table has `ENABLE` and `FORCE ROW LEVEL SECURITY` and
   a policy `wedding_id = current_wedding_id()`. `Tenant.with(wedding)` opens a transaction and
   sets `app.current_wedding_id` with `set_config(..., true)`, so the setting dies with the
   transaction and cannot leak through a pooled connection.

Supporting decisions:

- The application connects as `my_wedding`, a role with `NOSUPERUSER` and `NOBYPASSRLS`.
  Superusers skip RLS silently, so `Tenant.assert_enforceable!` refuses to run as one.
- Child tables reference their parent with a **composite foreign key**
  `(wedding_id, parent_id) → parent(wedding_id, id)`: a payment cannot point at another
  wedding's account even if both other layers failed.
- Foreign keys are `NO ACTION`, not `RESTRICT`: Postgres 18 reports `RESTRICT` with an error
  class Rails does not map to `InvalidForeignKey`.
- The schema is kept as **`db/structure.sql`**. Policies, functions and triggers do not fit in
  `schema.rb`. This requires a `pg_dump`/`psql` no older than the server in every image.
- Controllers that look a parent record up from a client-supplied id do it with `find` through
  the tenant scope (a 404), instead of mass-assigning the id and letting the database refuse.

## Consequences

- The isolation is tested where it lives: tests remove `FORCE ROW LEVEL SECURITY` or the
  `default_scope` and check that the isolation suite fails (it does: 6 and 23 failures).
- Every request runs inside one transaction. Long requests hold a connection for their whole
  duration; there are none today.
- The public guest page is the one place where the tenant comes from a URL slug instead of a
  session, and only for weddings that enabled it.
- Raw SQL reports still filter by `wedding_id` explicitly. RLS would filter them anyway; the
  explicit filter keeps the queries correct if they are ever run by a privileged role.
