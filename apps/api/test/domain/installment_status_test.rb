# frozen_string_literal: true

require "test_helper"

class InstallmentStatusTest < Minitest::Test
  TODAY = Date.new(2027, 3, 15)

  def status(paid_cents:, due_on:, amount_cents: 1_000_00)
    InstallmentStatus.derive(amount_cents: amount_cents, paid_cents: paid_cents, due_on: due_on, today: TODAY)
  end

  def test_nothing_paid_and_not_due_yet_is_pending
    assert_equal "pending", status(paid_cents: 0, due_on: TODAY + 1)
  end

  def test_due_today_is_not_overdue
    assert_equal "pending", status(paid_cents: 0, due_on: TODAY)
  end

  def test_part_paid_and_not_due_yet_is_partial
    assert_equal "partial", status(paid_cents: 400_00, due_on: TODAY + 1)
  end

  def test_paid_in_full_is_paid
    assert_equal "paid", status(paid_cents: 1_000_00, due_on: TODAY + 1)
  end

  def test_paid_in_full_stays_paid_after_the_due_date
    assert_equal "paid", status(paid_cents: 1_000_00, due_on: TODAY - 30)
  end

  def test_unpaid_after_the_due_date_is_overdue
    assert_equal "overdue", status(paid_cents: 0, due_on: TODAY - 1)
  end

  def test_part_paid_after_the_due_date_is_still_overdue
    assert_equal "overdue", status(paid_cents: 999_99, due_on: TODAY - 1)
  end
end
