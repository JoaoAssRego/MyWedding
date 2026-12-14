require_relative "support/tenant_tables"

# Vendor -> Contract -> Installment -> Payment, with PaymentAllocation linking
# payments to installments many-to-many, plus budget and savings accounts.
#
# Every amount is a bigint of cents with a CHECK. The module-5 "contracts"
# table (vendor as text, installments computed on the fly) is replaced here.
class CreateCoreFinance < ActiveRecord::Migration[8.1]
  include TenantTables

  def change
    drop_table :contracts do |t|
      t.text :vendor, null: false
      t.bigint :total_cents, null: false
      t.integer :installment_count, null: false
      t.timestamps
      t.check_constraint "total_cents >= 0", name: "contract_total_cents_check"
      t.check_constraint "installment_count >= 1", name: "contract_installment_count_check"
      t.check_constraint "total_cents >= installment_count", name: "total_cents_covers_installment_count"
    end

    create_tenant_table :categories do |t|
      t.text :name, null: false
      t.check_constraint "btrim(name) <> ''", name: "categories_name_present"
    end
    add_index :categories, "wedding_id, lower(name)", unique: true, name: "index_categories_on_wedding_and_name"

    create_tenant_table :budget_lines do |t|
      t.bigint :category_id, null: false
      t.text :description, null: false
      t.bigint :planned_cents, null: false
      t.check_constraint "btrim(description) <> ''", name: "budget_lines_description_present"
      t.check_constraint "planned_cents >= 0", name: "budget_lines_planned_cents_check"
    end
    add_tenant_foreign_key :budget_lines, :categories, column: :category_id, on_delete: :cascade

    create_tenant_table :vendors do |t|
      t.text :name, null: false
      t.bigint :category_id
      t.text :contact_name
      t.text :phone
      t.text :email
      t.text :document
      t.text :notes
      t.check_constraint "btrim(name) <> ''", name: "vendors_name_present"
    end
    add_tenant_foreign_key :vendors, :categories, column: :category_id

    create_tenant_table :contracts do |t|
      t.bigint :vendor_id, null: false
      t.bigint :category_id, null: false
      t.text :description, null: false
      t.bigint :total_cents, null: false
      t.date :signed_on
      t.text :notes
      t.check_constraint "btrim(description) <> ''", name: "contracts_description_present"
      t.check_constraint "total_cents > 0", name: "contracts_total_cents_check"
    end
    add_tenant_foreign_key :contracts, :vendors, column: :vendor_id
    add_tenant_foreign_key :contracts, :categories, column: :category_id

    create_tenant_table :installments do |t|
      t.bigint :contract_id, null: false
      t.integer :number, null: false
      t.bigint :amount_cents, null: false
      t.date :due_on, null: false
      t.index %i[contract_id number], unique: true
      t.index %i[wedding_id due_on]
      t.check_constraint "number >= 1", name: "installments_number_check"
      t.check_constraint "amount_cents > 0", name: "installments_amount_cents_check"
    end
    add_tenant_foreign_key :installments, :contracts, column: :contract_id, on_delete: :cascade

    create_tenant_table :accounts do |t|
      t.text :name, null: false
      t.text :kind, null: false, default: "savings"
      t.text :institution
      # How the balance is expected to grow from today on. Never used to
      # compute the past: past balances come from entries and snapshots.
      t.text :yield_kind, null: false, default: "none"
      # cdi_percent: share of the CDI in basis points (10000 = 100% of CDI).
      # fixed_annual: yearly rate in basis points (1200 = 12% a year).
      t.integer :yield_rate_bps, null: false, default: 0
      t.bigint :monthly_contribution_cents, null: false, default: 0
      t.datetime :archived_at
      t.check_constraint "btrim(name) <> ''", name: "accounts_name_present"
      t.check_constraint "kind IN ('checking', 'savings', 'investment', 'cash')", name: "accounts_kind_check"
      t.check_constraint "yield_kind IN ('none', 'cdi_percent', 'fixed_annual')", name: "accounts_yield_kind_check"
      t.check_constraint "yield_rate_bps BETWEEN 0 AND 100000", name: "accounts_yield_rate_bps_check"
      t.check_constraint "monthly_contribution_cents >= 0", name: "accounts_monthly_contribution_check"
    end

    create_tenant_table :account_entries do |t|
      t.bigint :account_id, null: false
      t.text :kind, null: false
      t.bigint :amount_cents, null: false
      t.date :occurred_on, null: false
      t.text :description
      t.index %i[account_id occurred_on]
      t.check_constraint "kind IN ('deposit', 'withdrawal')", name: "account_entries_kind_check"
      t.check_constraint "amount_cents > 0", name: "account_entries_amount_cents_check"
    end
    add_tenant_foreign_key :account_entries, :accounts, column: :account_id

    # A balance read from the bank. Signed: an overdrawn account is a fact too.
    create_tenant_table :balance_snapshots do |t|
      t.bigint :account_id, null: false
      t.date :observed_on, null: false
      t.bigint :balance_cents, null: false
      t.text :note
      t.index %i[account_id observed_on], unique: true
    end
    add_tenant_foreign_key :balance_snapshots, :accounts, column: :account_id

    create_tenant_table :payments do |t|
      t.bigint :account_id, null: false
      # Only for a payment (or the part of one) not allocated to installments:
      # a direct expense with no contract behind it.
      t.bigint :vendor_id
      t.bigint :category_id
      t.date :paid_on, null: false
      t.bigint :amount_cents, null: false
      t.text :payment_method, null: false, default: "pix"
      t.text :description
      t.text :notes
      t.index %i[wedding_id paid_on]
      t.check_constraint "amount_cents > 0", name: "payments_amount_cents_check"
      t.check_constraint "payment_method IN ('pix', 'boleto', 'card', 'transfer', 'cash', 'other')",
        name: "payments_payment_method_check"
    end
    add_tenant_foreign_key :payments, :accounts, column: :account_id
    add_tenant_foreign_key :payments, :vendors, column: :vendor_id
    add_tenant_foreign_key :payments, :categories, column: :category_id

    create_tenant_table :payment_allocations do |t|
      t.bigint :payment_id, null: false
      t.bigint :installment_id, null: false
      t.bigint :amount_cents, null: false
      t.index %i[payment_id installment_id], unique: true
      t.check_constraint "amount_cents > 0", name: "payment_allocations_amount_cents_check"
    end
    add_tenant_foreign_key :payment_allocations, :payments, column: :payment_id, on_delete: :cascade
    add_tenant_foreign_key :payment_allocations, :installments, column: :installment_id

    reversible do |dir|
      dir.up { execute allocation_limits_sql }
      dir.down do
        execute <<~SQL
          DROP TRIGGER installments_cover_allocations ON installments;
          DROP TRIGGER payments_cover_allocations ON payments;
          DROP TRIGGER payment_allocations_within_limits ON payment_allocations;
          DROP FUNCTION enforce_allocation_limits();
        SQL
      end
    end
  end

  private

  # A CHECK cannot look at other rows, so the two "sum of allocations" rules
  # live in a trigger: allocations never exceed the payment they come from,
  # and never exceed the installment they settle. The parent rows are locked
  # first, so two concurrent allocations cannot both pass.
  def allocation_limits_sql
    <<~SQL
      CREATE FUNCTION enforce_allocation_limits() RETURNS trigger
      LANGUAGE plpgsql AS $$
      DECLARE
        target_payment_ids bigint[];
        target_installment_ids bigint[];
        offending record;
      BEGIN
        IF TG_TABLE_NAME = 'payment_allocations' THEN
          target_payment_ids := ARRAY[NEW.payment_id];
          target_installment_ids := ARRAY[NEW.installment_id];
        ELSIF TG_TABLE_NAME = 'payments' THEN
          target_payment_ids := ARRAY[NEW.id];
          target_installment_ids := ARRAY[]::bigint[];
        ELSE
          target_payment_ids := ARRAY[]::bigint[];
          target_installment_ids := ARRAY[NEW.id];
        END IF;

        PERFORM 1 FROM payments WHERE id = ANY(target_payment_ids) FOR UPDATE;
        PERFORM 1 FROM installments WHERE id = ANY(target_installment_ids) FOR UPDATE;

        SELECT p.id, p.amount_cents, SUM(a.amount_cents) AS allocated INTO offending
        FROM payments p JOIN payment_allocations a ON a.payment_id = p.id
        WHERE p.id = ANY(target_payment_ids)
        GROUP BY p.id, p.amount_cents
        HAVING SUM(a.amount_cents) > p.amount_cents;
        IF FOUND THEN
          RAISE EXCEPTION 'allocations (%) exceed the amount (%) of payment %',
            offending.allocated, offending.amount_cents, offending.id
            USING ERRCODE = 'check_violation', CONSTRAINT = 'allocations_within_payment';
        END IF;

        SELECT i.id, i.amount_cents, SUM(a.amount_cents) AS allocated INTO offending
        FROM installments i JOIN payment_allocations a ON a.installment_id = i.id
        WHERE i.id = ANY(target_installment_ids)
        GROUP BY i.id, i.amount_cents
        HAVING SUM(a.amount_cents) > i.amount_cents;
        IF FOUND THEN
          RAISE EXCEPTION 'allocations (%) exceed the amount (%) of installment %',
            offending.allocated, offending.amount_cents, offending.id
            USING ERRCODE = 'check_violation', CONSTRAINT = 'allocations_within_installment';
        END IF;

        RETURN NULL;
      END
      $$;

      CREATE TRIGGER payment_allocations_within_limits
        AFTER INSERT OR UPDATE ON payment_allocations
        FOR EACH ROW EXECUTE FUNCTION enforce_allocation_limits();

      CREATE TRIGGER payments_cover_allocations
        AFTER UPDATE OF amount_cents ON payments
        FOR EACH ROW EXECUTE FUNCTION enforce_allocation_limits();

      CREATE TRIGGER installments_cover_allocations
        AFTER UPDATE OF amount_cents ON installments
        FOR EACH ROW EXECUTE FUNCTION enforce_allocation_limits();
    SQL
  end
end
