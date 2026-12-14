require_relative "support/tenant_tables"

class CreateCdiRatesAndDueDigests < ActiveRecord::Migration[8.1]
  include TenantTables

  def change
    # Central Bank SGS series 12: CDI, percent per business day, as published.
    # Public market data, not tenant data: no wedding_id, no RLS.
    create_table :cdi_rates do |t|
      t.date :date, null: false
      t.decimal :daily_rate_percent, precision: 12, scale: 8, null: false
      t.timestamps
      t.index :date, unique: true
      t.check_constraint "daily_rate_percent >= 0 AND daily_rate_percent < 1", name: "cdi_rates_daily_rate_range"
    end

    # One digest per wedding per day: the unique index is what makes the daily
    # job safe to run twice.
    create_tenant_table :due_digests do |t|
      t.date :sent_on, null: false
      t.integer :installments_count, null: false, default: 0
      t.integer :recipients_count, null: false, default: 0
      t.index %i[wedding_id sent_on], unique: true
    end
  end
end
