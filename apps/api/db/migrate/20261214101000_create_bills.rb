require_relative "support/tenant_tables"

# The month outside the wedding: rent, the card invoice, a loan (docs/adr/0012).
#
# A bill is a rule ("R$ 1,800 on the 5th of every month"). The months it falls
# due are computed from the rule, never generated in advance. A row in
# bill_occurrences exists only for a month that differs from the rule: the
# amount was another one, or the bill was paid.
class CreateBills < ActiveRecord::Migration[8.1]
  include TenantTables

  CATEGORIES = %w[housing utilities food transport health education subscriptions card debt leisure personal
    other].freeze

  def change
    create_tenant_table :bills do |t|
      t.text :description, null: false
      t.text :category, null: false, default: "other"
      # What one occurrence is expected to cost.
      t.bigint :amount_cents, null: false
      t.text :recurrence, null: false, default: "monthly"
      # The first due date; its day of the month is the due day from then on.
      t.date :first_due_on, null: false
      # The last day an occurrence may fall due. NULL: no end in sight.
      t.date :ends_on
      t.text :notes
      t.check_constraint "btrim(description) <> ''", name: "bills_description_present"
      t.check_constraint "category IN (#{CATEGORIES.map { |name| "'#{name}'" }.join(', ')})",
        name: "bills_category_check"
      t.check_constraint "amount_cents > 0", name: "bills_amount_cents_check"
      t.check_constraint "recurrence IN ('once', 'monthly', 'yearly')", name: "bills_recurrence_check"
      t.check_constraint "ends_on IS NULL OR ends_on >= first_due_on", name: "bills_ends_after_it_starts"
    end

    create_tenant_table :bill_occurrences do |t|
      t.bigint :bill_id, null: false
      # The first day of the month the occurrence belongs to.
      t.date :month, null: false
      # What this month costs: the expected amount while unpaid, the amount
      # paid afterwards. Zero means the bill was skipped this month.
      t.bigint :amount_cents, null: false
      t.date :paid_on
      # The withdrawal the payment made on an account, when it named one.
      t.bigint :account_entry_id
      t.index %i[bill_id month], unique: true
      t.index %i[wedding_id month]
      t.index :account_entry_id, unique: true, where: "account_entry_id IS NOT NULL",
        name: "index_bill_occurrences_one_per_account_entry"
      t.check_constraint "EXTRACT(DAY FROM month) = 1", name: "bill_occurrences_month_is_first_day"
      t.check_constraint "amount_cents >= 0", name: "bill_occurrences_amount_cents_check"
      t.check_constraint "account_entry_id IS NULL OR paid_on IS NOT NULL",
        name: "bill_occurrences_entry_needs_payment"
    end
    add_tenant_foreign_key :bill_occurrences, :bills, column: :bill_id, on_delete: :cascade
    add_foreign_key :bill_occurrences, :account_entries,
      column: %i[wedding_id account_entry_id], primary_key: %i[wedding_id id],
      name: "fk_bill_occurrences_account_entry_id"

    # What the couple earns in a month, to tell whether the month closes.
    add_column :weddings, :monthly_income_cents, :bigint
    add_check_constraint :weddings, "monthly_income_cents IS NULL OR monthly_income_cents >= 0",
      name: "weddings_monthly_income_check"
  end
end
