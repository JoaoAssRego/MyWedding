require_relative "support/tenant_tables"

# Guest list behind the public area (/w/:slug). A guest answers the RSVP with
# the invite code printed on the invitation; no account is needed.
class CreateGuests < ActiveRecord::Migration[8.1]
  include TenantTables

  def change
    create_tenant_table :guests do |t|
      t.text :name, null: false
      t.text :email
      t.text :phone
      t.text :group_name
      t.integer :party_size, null: false, default: 1
      t.text :rsvp_status, null: false, default: "pending"
      t.integer :confirmed_count
      t.text :invite_code, null: false
      t.text :message
      t.text :notes
      t.datetime :responded_at
      t.index %i[wedding_id invite_code], unique: true
      t.check_constraint "btrim(name) <> ''", name: "guests_name_present"
      t.check_constraint "party_size BETWEEN 1 AND 20", name: "guests_party_size_check"
      t.check_constraint "rsvp_status IN ('pending', 'confirmed', 'declined')", name: "guests_rsvp_status_check"
      t.check_constraint "confirmed_count IS NULL OR confirmed_count BETWEEN 0 AND party_size",
        name: "guests_confirmed_count_check"
    end
  end
end
