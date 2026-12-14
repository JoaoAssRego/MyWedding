# The tenant of the current unit of work, as the database sees it.
#
# Tenant isolation has three layers (README, docs/adr/0003):
#
#   1. the wedding comes from the authenticated session, never from params;
#   2. every model that includes TenantScoped filters by Current.wedding;
#   3. row level security in Postgres hides every row of another wedding.
#
# This module is layer 3 from the Ruby side. Tenant.with opens a transaction
# and sets `app.current_wedding_id` for it with set_config(..., true): the
# setting is local to the transaction, so it can never leak to the next
# request that borrows the same pooled connection.
module Tenant
  SETTING = "app.current_wedding_id".freeze

  class NotEnforceable < StandardError; end

  def self.with(wedding)
    previous_wedding = Current.wedding
    raise ArgumentError, "A wedding is required" if wedding.nil?

    assert_enforceable!

    ApplicationRecord.transaction(requires_new: true) do
      previous_id = current_id
      apply(wedding.id)
      Current.wedding = wedding
      result = yield
      # On success, hand the outer transaction back the tenant it had. On
      # failure the savepoint rollback undoes the setting by itself.
      apply(previous_id)
      result
    end
  ensure
    Current.wedding = previous_wedding
  end

  def self.current_id
    ApplicationRecord.connection.select_value("SELECT current_wedding_id()")
  end

  def self.apply(wedding_id)
    sql = ApplicationRecord.sanitize_sql_array([ "SELECT set_config(?, ?, true)", SETTING, wedding_id.to_s ])
    ApplicationRecord.connection.execute(sql)
  end
  private_class_method :apply

  # Row level security does not apply to superusers nor to BYPASSRLS roles.
  # Connecting as one would turn the last barrier off without any error, so
  # the first use in each process checks the role and refuses to continue.
  def self.assert_enforceable!
    return if @enforceable

    bypasses = ApplicationRecord.connection.select_value(
      "SELECT rolsuper OR rolbypassrls FROM pg_roles WHERE rolname = current_user"
    )
    if bypasses
      raise NotEnforceable, "The database role bypasses row level security. Connect as a role without " \
        "SUPERUSER and BYPASSRLS (see docker/postgres/init/01-app-role.sql)."
    end

    @enforceable = true
  end
end
