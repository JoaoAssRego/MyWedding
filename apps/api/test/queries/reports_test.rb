require "test_helper"

class ReportsTest < ActiveSupport::TestCase
  TODAY = Date.new(2027, 1, 15)

  setup do
    # The clock is frozen: "today" decides what is overdue and which balance
    # snapshots are in the past.
    travel_to Time.zone.local(2027, 1, 15, 12)
    @wedding, = create_wedding(wedding_date: Date.new(2027, 6, 20))
  end

  # --- account balances -----------------------------------------------------

  test "a balance starts from the latest snapshot and adds what moved after it" do
    in_wedding(@wedding) do
      account = create_account
      account.balance_snapshots.create!(observed_on: Date.new(2026, 12, 1), balance_cents: 500_00)
      account.balance_snapshots.create!(observed_on: Date.new(2027, 1, 1), balance_cents: 10_000_00)
      # Before the latest snapshot: already inside the observed balance.
      account.account_entries.create!(kind: "deposit", amount_cents: 999_00, occurred_on: Date.new(2026, 12, 20))
      # On the snapshot day: the snapshot is the end of that day.
      account.account_entries.create!(kind: "deposit", amount_cents: 111_00, occurred_on: Date.new(2027, 1, 1))
      account.account_entries.create!(kind: "deposit", amount_cents: 2_000_00, occurred_on: Date.new(2027, 1, 5))
      account.account_entries.create!(kind: "withdrawal", amount_cents: 300_00, occurred_on: Date.new(2027, 1, 6))
      create_payment(account: account, amount_cents: 1_200_00, paid_on: Date.new(2027, 1, 10))
      # After the day asked for.
      create_payment(account: account, amount_cents: 5_000_00, paid_on: Date.new(2027, 1, 20))

      balance = Reports::AccountBalances.call(wedding: @wedding, on: TODAY).fetch(account.id)

      assert_equal 10_000_00 + 2_000_00 - 300_00 - 1_200_00, balance.balance_cents
      assert_equal Date.new(2027, 1, 1), balance.snapshot_on
    end
  end

  test "without a snapshot the balance starts from zero" do
    in_wedding(@wedding) do
      account = create_account
      account.account_entries.create!(kind: "deposit", amount_cents: 700_00, occurred_on: Date.new(2027, 1, 2))
      create_payment(account: account, amount_cents: 900_00, paid_on: Date.new(2027, 1, 3))

      balance = Reports::AccountBalances.call(wedding: @wedding, on: TODAY).fetch(account.id)

      assert_equal(-200_00, balance.balance_cents)
      assert_nil balance.snapshot_on
    end
  end

  # --- budget ---------------------------------------------------------------

  test "planned, contracted and paid are three different numbers per category" do
    in_wedding(@wedding) do
      buffet = create_category(name: "Buffet")
      flowers = create_category(name: "Flores")
      buffet.budget_lines.create!(description: "Jantar", planned_cents: 30_000_00)
      buffet.budget_lines.create!(description: "Doces", planned_cents: 4_000_00)
      flowers.budget_lines.create!(description: "Arranjos", planned_cents: 2_000_00)
      contract = create_contract(total_cents: 36_000_00, count: 3, category: buffet)
      account = create_account
      create_payment(account: account, amount_cents: 12_000_00, allocations: [ [ contract.installments.first, 12_000_00 ] ])
      # 500 of this one go to an installment; the other 150 are a direct expense on flowers.
      create_payment(account: account, amount_cents: 650_00, category: flowers,
        allocations: [ [ contract.installments.second, 500_00 ] ])
      create_payment(account: account, amount_cents: 80_00)

      report = Reports::Budget.call(wedding: @wedding)
      by_name = report[:categories].index_by { |row| row[:name] }

      assert_equal(
        { planned_cents: 34_000_00, contracted_cents: 36_000_00, paid_cents: 12_500_00, direct_cents: 0,
          outstanding_cents: 23_500_00, committed_cents: 36_000_00, variance_cents: -2_000_00 },
        by_name["Buffet"].slice(:planned_cents, :contracted_cents, :paid_cents, :direct_cents, :outstanding_cents,
          :committed_cents, :variance_cents)
      )
      assert_equal 150_00, by_name["Flores"][:paid_cents]
      assert_equal 1_850_00, by_name["Flores"][:variance_cents]
      assert_equal 80_00, by_name["Sem categoria"][:paid_cents]
      assert_equal [ "Buffet", "Flores", "Sem categoria" ], report[:categories].map { |row| row[:name] }
      assert_equal 36_000_00, report[:totals][:planned_cents]
      assert_equal 12_000_00 + 650_00 + 80_00, report[:totals][:paid_cents]
    end
  end

  # --- cash flow ------------------------------------------------------------

  test "the projection puts overdue installments in the current month and runs through the wedding month" do
    in_wedding(@wedding) do
      create_investment(account: create_account(balance_cents: 5_000_00), monthly_contribution_cents: 1_000_00)
      contract = create_contract(total_cents: 3_000_00, count: 3, first_due_on: Date.new(2026, 12, 10))
      # Paid after the account's balance snapshot (30 days ago), so it counts.
      create_payment(account: Account.first, amount_cents: 400_00, paid_on: Date.new(2026, 12, 20),
        allocations: [ [ contract.installments.first, 400_00 ] ])

      result = Reports::CashFlow.call(wedding: @wedding, today: TODAY)
      months = result[:projection].months

      assert_equal Date.new(2027, 1, 1), months.first.month
      assert_equal Date.new(2027, 6, 1), months.last.month
      # December's unpaid 600 is still owed, so it lands in January with January's 1,000.
      assert_equal 1_600_00, months.first.due_cents
      assert_equal 1_000_00, months.second.due_cents
      assert_equal 5_000_00 - 400_00, result[:opening_balance_cents]
      assert result[:projection].covered
    end
  end

  test "the CDI comes from the Central Bank series when it is fresh" do
    CdiRate.create!(date: TODAY - 1, daily_rate_percent: "0.05")
    CdiRate.create!(date: TODAY - 2, daily_rate_percent: "0.07")
    @wedding.update!(manual_cdi_annual_bps: 1_000)

    rate = Reports::Cdi.call(wedding: @wedding, today: TODAY)

    assert_equal "bcb", rate.source
    assert_in_delta 0.0006, rate.daily_rate, 1e-12
    assert_equal TODAY - 1, rate.as_of
  end

  test "a stale series falls back to the manual rate" do
    CdiRate.create!(date: TODAY - 40, daily_rate_percent: "0.05")
    @wedding.update!(manual_cdi_annual_bps: 1_200)

    rate = Reports::Cdi.call(wedding: @wedding, today: TODAY)

    assert_equal "manual", rate.source
    assert_in_delta 0.12, rate.annual_rate, 1e-9
  end

  test "with no series and no manual rate the CDI is zero" do
    rate = Reports::Cdi.call(wedding: @wedding, today: TODAY)

    assert_equal [ "none", 0.0 ], [ rate.source, rate.daily_rate ]
  end

  # --- alerts ---------------------------------------------------------------

  test "alerts list overdue installments and the ones inside the window, never the paid ones" do
    @wedding.update!(alert_days_ahead: 7)
    in_wedding(@wedding) do
      contract = Contracts::Create.call(
        attributes: { vendor: create_vendor, category: create_category, description: "Foto", total_cents: 400_00 },
        schedule: { installments: [
          { amount_cents: 100_00, due_on: (TODAY - 20).iso8601 },
          { amount_cents: 100_00, due_on: (TODAY - 3).iso8601 },
          { amount_cents: 100_00, due_on: (TODAY + 7).iso8601 },
          { amount_cents: 100_00, due_on: (TODAY + 8).iso8601 }
        ] }
      )
      create_payment(account: create_account, amount_cents: 100_00, allocations: [ [ contract.installments.first, 100_00 ] ])

      alerts = Reports::Alerts.call(wedding: @wedding, today: TODAY)

      assert_equal [ 2, 3 ], alerts.map(&:number)
    end
  end
end
