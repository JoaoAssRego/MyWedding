# frozen_string_literal: true

require "test_helper"

class InstallmentPlanTest < Minitest::Test
  def build(total_cents:, count:, first_due_on: Date.new(2027, 1, 10), interval_months: 1)
    InstallmentPlan.build(
      total: Money.from_cents(total_cents), count: count, first_due_on: first_due_on,
      interval_months: interval_months
    )
  end

  def test_amounts_add_up_to_the_total
    entries = build(total_cents: 17_500_00, count: 27)

    assert_equal 27, entries.size
    assert_equal 17_500_00, entries.sum { |entry| entry.amount.cents }
  end

  def test_the_remainder_goes_to_the_first_installments
    entries = build(total_cents: 100_00, count: 3)

    assert_equal [ 33_34, 33_33, 33_33 ], entries.map { |entry| entry.amount.cents }
  end

  def test_numbers_start_at_one
    assert_equal [ 1, 2, 3 ], build(total_cents: 300, count: 3).map(&:number)
  end

  def test_due_dates_advance_one_month_at_a_time
    entries = build(total_cents: 300, count: 3, first_due_on: Date.new(2027, 11, 10))

    assert_equal [ Date.new(2027, 11, 10), Date.new(2027, 12, 10), Date.new(2028, 1, 10) ], entries.map(&:due_on)
  end

  def test_day_31_clamps_to_the_end_of_shorter_months_without_drifting
    entries = build(total_cents: 400, count: 4, first_due_on: Date.new(2027, 1, 31))

    assert_equal [ Date.new(2027, 1, 31), Date.new(2027, 2, 28), Date.new(2027, 3, 31), Date.new(2027, 4, 30) ],
      entries.map(&:due_on)
  end

  def test_interval_in_months
    entries = build(total_cents: 300, count: 3, interval_months: 3)

    assert_equal [ Date.new(2027, 1, 10), Date.new(2027, 4, 10), Date.new(2027, 7, 10) ], entries.map(&:due_on)
  end

  def test_rejects_a_total_that_is_not_money
    error = assert_raises(ArgumentError) do
      InstallmentPlan.build(total: 300, count: 3, first_due_on: Date.new(2027, 1, 10))
    end
    assert_equal "Total must be Money", error.message
  end

  def test_rejects_an_interval_out_of_range
    error = assert_raises(ArgumentError) { build(total_cents: 300, count: 3, interval_months: 0) }
    assert_equal "Interval must be an Integer between 1 and 12 months", error.message
  end

  def test_rejects_more_installments_than_the_limit
    error = assert_raises(ArgumentError) { build(total_cents: 100_000_00, count: 121) }
    assert_equal "Count must be at most 120", error.message
  end
end
