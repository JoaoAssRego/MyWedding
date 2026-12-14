# frozen_string_literal: true

require "test_helper"

class CashFlowProjectionTest < Minitest::Test
  TODAY = Date.new(2027, 1, 15)

  def account(id:, balance_cents:, monthly_contribution_cents: 0, daily_rate: 0.0)
    CashFlowProjection::Account.new(id:, balance_cents:, monthly_contribution_cents:, daily_rate:)
  end

  def project(accounts:, dues: {}, through: Date.new(2027, 4, 1))
    CashFlowProjection.call(accounts: accounts, dues_by_month: dues, today: TODAY, through: through)
  end

  def test_one_month_per_calendar_month_from_today_through_the_horizon
    result = project(accounts: [ account(id: 1, balance_cents: 1_000_00) ])

    assert_equal [ Date.new(2027, 1, 1), Date.new(2027, 2, 1), Date.new(2027, 3, 1), Date.new(2027, 4, 1) ],
      result.months.map(&:month)
  end

  def test_dues_leave_and_contributions_enter
    result = project(
      accounts: [ account(id: 1, balance_cents: 1_000_00, monthly_contribution_cents: 500_00) ],
      dues: { Date.new(2027, 2, 1) => 1_200_00 }
    )
    february = result.months[1]

    assert_equal 1_000_00, february.opening_cents
    assert_equal 500_00, february.contributions_cents
    assert_equal 1_200_00, february.due_cents
    assert_equal 300_00, february.closing_cents
    assert result.covered
  end

  def test_the_contribution_of_the_current_month_is_not_counted_again
    result = project(accounts: [ account(id: 1, balance_cents: 1_000_00, monthly_contribution_cents: 500_00) ])

    assert_equal 0, result.months.first.contributions_cents
    assert_equal 500_00, result.months[1].contributions_cents
  end

  def test_running_out_of_cash_in_a_month_is_flagged_even_when_the_total_looks_fine
    # 3 x 2,000 of contributions against 4,000 due: the total covers it, but
    # the bill arrives in February, before the money does.
    result = project(
      accounts: [ account(id: 1, balance_cents: 500_00, monthly_contribution_cents: 2_000_00) ],
      dues: { Date.new(2027, 2, 1) => 4_000_00 }
    )

    refute result.covered
    assert_equal Date.new(2027, 2, 1), result.first_shortfall_month
    assert_equal(-1_500_00, result.lowest_balance_cents)
    assert_operator result.final_balance_cents, :>, 0
  end

  def test_dues_are_taken_from_the_lowest_rate_account_first
    checking = account(id: 1, balance_cents: 1_000_00)
    savings = account(id: 2, balance_cents: 10_000_00, daily_rate: 0.0005)
    with_due = project(accounts: [ savings, checking ], dues: { Date.new(2027, 1, 1) => 1_000_00 })
    without_due = project(accounts: [ savings ], dues: {})

    # The whole due came out of checking, so savings yields exactly as if
    # nothing had been paid.
    assert_equal without_due.total_yield_cents, with_due.total_yield_cents
  end

  def test_yield_in_the_current_month_counts_only_the_business_days_left
    # From Friday 15/01 to 31/01 there are 10 business days (18-22 and 25-29).
    result = project(accounts: [ account(id: 1, balance_cents: 100_000_00, daily_rate: 0.0005) ],
      through: Date.new(2027, 1, 31))
    expected = YieldRate.yield_cents(balance_cents: 100_000_00, daily_rate: 0.0005, business_days: 10)

    assert_equal expected, result.months.first.yield_cents
    assert_equal 100_000_00 + expected, result.final_balance_cents
  end

  def test_dues_with_no_account_at_all_are_a_shortfall
    result = project(accounts: [], dues: { Date.new(2027, 2, 1) => 800_00 })

    refute result.covered
    assert_equal(-800_00, result.final_balance_cents)
  end

  def test_totals_add_up
    result = project(
      accounts: [ account(id: 1, balance_cents: 5_000_00, monthly_contribution_cents: 1_000_00) ],
      dues: { Date.new(2027, 2, 1) => 700_00, Date.new(2027, 4, 1) => 300_00 }
    )

    assert_equal 1_000_00, result.total_due_cents
    assert_equal 3_000_00, result.total_contributions_cents
    assert_equal 5_000_00 + 3_000_00 - 1_000_00, result.final_balance_cents
  end
end
