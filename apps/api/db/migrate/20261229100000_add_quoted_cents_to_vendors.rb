# What a vendor asked for the job, before any contract (docs/adr/0015).
#
# Optional, and never zero: "no quote yet" is NULL. It is not a commitment, so
# no report adds it up.
class AddQuotedCentsToVendors < ActiveRecord::Migration[8.1]
  def change
    add_column :vendors, :quoted_cents, :bigint
    add_check_constraint :vendors, "quoted_cents IS NULL OR quoted_cents > 0", name: "vendors_quoted_cents_check"
  end
end
