require_relative "support/tenant_tables"

# An account and an investment are two things (docs/adr/0011).
#
# Until here an account carried the yield and the monthly contribution, and
# "investment" was one of its kinds. Now the account is where the money is (a
# bank, a broker, a wallet) with its cash balance, and an investment is a
# position held inside an account: a CDB, a Tesouro bond, a savings box. Yield
# and monthly contribution belong to the investment.
class SplitInvestmentsFromAccounts < ActiveRecord::Migration[8.1]
  include TenantTables

  def up
    create_tenant_table :investments do |t|
      t.bigint :account_id, null: false
      t.text :name, null: false
      t.text :kind, null: false, default: "cdb"
      # How the balance is expected to grow from today on. Never used to
      # compute the past: past yield is what the couple reads at the bank.
      t.text :yield_kind, null: false, default: "none"
      # cdi_percent: share of the CDI in basis points (10000 = 100% of CDI).
      # fixed_annual: yearly rate in basis points (1200 = 12% a year).
      t.integer :yield_rate_bps, null: false, default: 0
      t.bigint :monthly_contribution_cents, null: false, default: 0
      t.datetime :archived_at
      t.check_constraint "btrim(name) <> ''", name: "investments_name_present"
      t.check_constraint "kind IN ('cdb', 'lci_lca', 'treasury', 'fund', 'savings', 'stocks', 'other')",
        name: "investments_kind_check"
      t.check_constraint "yield_kind IN ('none', 'cdi_percent', 'fixed_annual')", name: "investments_yield_kind_check"
      t.check_constraint "yield_rate_bps BETWEEN 0 AND 100000", name: "investments_yield_rate_bps_check"
      t.check_constraint "monthly_contribution_cents >= 0", name: "investments_monthly_contribution_check"
    end
    add_tenant_foreign_key :investments, :accounts, column: :account_id

    # The ledger of an investment. Its balance is the sum of the rows: what
    # went in, minus what came out, plus what it yielded. A deposit or a
    # withdrawal may point at the movement it caused on the account's cash.
    create_tenant_table :investment_entries do |t|
      t.bigint :investment_id, null: false
      t.text :kind, null: false
      # Positive for deposits and withdrawals. Signed for yield: a fund can
      # lose value.
      t.bigint :amount_cents, null: false
      t.date :occurred_on, null: false
      t.text :description
      t.bigint :account_entry_id
      t.index %i[investment_id occurred_on]
      t.index :account_entry_id, unique: true, where: "account_entry_id IS NOT NULL",
        name: "index_investment_entries_one_per_account_entry"
      t.check_constraint "kind IN ('deposit', 'withdrawal', 'yield')", name: "investment_entries_kind_check"
      t.check_constraint "CASE WHEN kind = 'yield' THEN amount_cents <> 0 ELSE amount_cents > 0 END",
        name: "investment_entries_amount_cents_check"
      t.check_constraint "kind <> 'yield' OR account_entry_id IS NULL", name: "investment_entries_yield_stays_inside"
    end
    add_tenant_foreign_key :investment_entries, :investments, column: :investment_id, on_delete: :cascade
    # NO ACTION on purpose: the account's movement cannot be deleted while the
    # investment still says the money came from it.
    add_foreign_key :investment_entries, :account_entries,
      column: %i[wedding_id account_entry_id], primary_key: %i[wedding_id id],
      name: "fk_investment_entries_account_entry_id"

    # The old list of kinds goes first: the rows are renamed in between.
    remove_check_constraint :accounts, name: "accounts_kind_check"
    carry_account_settings_over
    add_check_constraint :accounts, "kind IN ('checking', 'savings', 'brokerage', 'cash')", name: "accounts_kind_check"
    remove_column :accounts, :yield_kind
    remove_column :accounts, :yield_rate_bps
    remove_column :accounts, :monthly_contribution_cents
  end

  # Puts the columns back. The settings that moved to investments are not
  # copied back: an account may now hold several investments, and there is no
  # single rate to restore.
  def down
    add_column :accounts, :yield_kind, :text, null: false, default: "none"
    add_column :accounts, :yield_rate_bps, :integer, null: false, default: 0
    add_column :accounts, :monthly_contribution_cents, :bigint, null: false, default: 0
    add_check_constraint :accounts, "yield_kind IN ('none', 'cdi_percent', 'fixed_annual')",
      name: "accounts_yield_kind_check"
    add_check_constraint :accounts, "yield_rate_bps BETWEEN 0 AND 100000", name: "accounts_yield_rate_bps_check"
    add_check_constraint :accounts, "monthly_contribution_cents >= 0", name: "accounts_monthly_contribution_check"

    remove_check_constraint :accounts, name: "accounts_kind_check"
    each_wedding { execute "UPDATE accounts SET kind = 'investment' WHERE kind = 'brokerage'" }
    add_check_constraint :accounts, "kind IN ('checking', 'savings', 'investment', 'cash')", name: "accounts_kind_check"

    drop_table :investment_entries
    drop_table :investments
  end

  private

  # An account that yielded or received a monthly contribution gets one
  # investment carrying those settings. The money itself stays where it was,
  # as the account's cash: moving it is one deposit in the application, and
  # only the couple knows how much of the balance is actually invested.
  def carry_account_settings_over
    each_wedding do
      execute <<~SQL
        INSERT INTO investments
          (wedding_id, account_id, name, kind, yield_kind, yield_rate_bps, monthly_contribution_cents,
           created_at, updated_at)
        SELECT wedding_id, id, name, 'other', yield_kind, yield_rate_bps, monthly_contribution_cents, now(), now()
        FROM accounts
        WHERE yield_kind <> 'none' OR monthly_contribution_cents > 0
      SQL
      execute "UPDATE accounts SET kind = 'brokerage' WHERE kind = 'investment'"
    end
  end

  # Tenant tables are behind forced row level security, which hides every row
  # from a statement that names no tenant — migrations included. So the data
  # is changed one wedding at a time, the way the application does it.
  def each_wedding
    select_values("SELECT id FROM weddings ORDER BY id").each do |wedding_id|
      execute "SELECT set_config('app.current_wedding_id', '#{Integer(wedding_id)}', true)"
      yield
    end
    execute "SELECT set_config('app.current_wedding_id', '', true)"
  end
end
