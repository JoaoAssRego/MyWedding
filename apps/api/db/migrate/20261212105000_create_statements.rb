require_relative "support/tenant_tables"

# Bank statement import (OFX/CSV) and reconciliation. A statement line is a
# fact from the bank; reconciling means pointing it at the payment or account
# entry that the couple recorded by hand.
class CreateStatements < ActiveRecord::Migration[8.1]
  include TenantTables

  def change
    create_tenant_table :statement_imports do |t|
      t.bigint :account_id, null: false
      t.references :imported_by, foreign_key: { to_table: :users }
      t.text :filename, null: false
      t.text :file_format, null: false
      t.date :period_start
      t.date :period_end
      t.bigint :ledger_balance_cents
      t.date :ledger_balance_on
      t.integer :lines_count, null: false, default: 0
      t.integer :duplicates_count, null: false, default: 0
      t.check_constraint "file_format IN ('ofx', 'csv')", name: "statement_imports_file_format_check"
    end
    add_tenant_foreign_key :statement_imports, :accounts, column: :account_id

    create_tenant_table :statement_lines do |t|
      t.bigint :statement_import_id, null: false
      t.bigint :account_id, null: false
      t.date :posted_on, null: false
      # Signed: negative leaves the account, positive enters it.
      t.bigint :amount_cents, null: false
      t.text :description
      t.text :external_id
      # Identity of the line inside its account; importing the same file twice
      # hits the unique index instead of duplicating the statement.
      t.text :fingerprint, null: false
      t.bigint :payment_id
      t.bigint :account_entry_id
      t.datetime :ignored_at
      t.index %i[account_id fingerprint], unique: true
      t.index %i[wedding_id posted_on]
      t.index :payment_id, unique: true, where: "payment_id IS NOT NULL", name: "index_statement_lines_one_per_payment"
      t.index :account_entry_id, unique: true, where: "account_entry_id IS NOT NULL",
        name: "index_statement_lines_one_per_entry"
      t.check_constraint "amount_cents <> 0", name: "statement_lines_amount_cents_check"
      t.check_constraint "num_nonnulls(payment_id, account_entry_id) <= 1", name: "statement_lines_single_match"
    end
    add_tenant_foreign_key :statement_lines, :statement_imports, column: :statement_import_id, on_delete: :cascade
    add_tenant_foreign_key :statement_lines, :accounts, column: :account_id
    add_foreign_key :statement_lines, :payments,
      column: %i[wedding_id payment_id], primary_key: %i[wedding_id id], name: "fk_statement_lines_payment_id"
    add_foreign_key :statement_lines, :account_entries,
      column: %i[wedding_id account_entry_id], primary_key: %i[wedding_id id],
      name: "fk_statement_lines_account_entry_id"
  end
end
