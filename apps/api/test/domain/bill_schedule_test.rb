# frozen_string_literal: true

require "test_helper"

class BillScheduleTest < Minitest::Test
  def due_on(month, recurrence: "monthly", first_due_on: Date.new(2027, 1, 10), ends_on: nil)
    BillSchedule.due_on(recurrence:, first_due_on:, ends_on:, month:)
  end

  def test_a_monthly_bill_falls_due_on_the_same_day_every_month
    assert_equal Date.new(2027, 1, 10), due_on(Date.new(2027, 1, 1))
    assert_equal Date.new(2027, 2, 10), due_on(Date.new(2027, 2, 1))
    assert_equal Date.new(2028, 3, 10), due_on(Date.new(2028, 3, 25))
  end

  def test_a_bill_does_not_exist_before_its_first_due_date
    assert_nil due_on(Date.new(2026, 12, 1))
  end

  def test_a_short_month_takes_its_last_day_and_the_next_one_goes_back
    first = Date.new(2027, 1, 31)

    assert_equal Date.new(2027, 2, 28), due_on(Date.new(2027, 2, 1), first_due_on: first)
    assert_equal Date.new(2027, 3, 31), due_on(Date.new(2027, 3, 1), first_due_on: first)
    assert_equal Date.new(2028, 2, 29), due_on(Date.new(2028, 2, 1), first_due_on: first)
  end

  def test_a_one_off_bill_falls_due_only_in_its_own_month
    assert_equal Date.new(2027, 1, 10), due_on(Date.new(2027, 1, 1), recurrence: "once")
    assert_nil due_on(Date.new(2027, 2, 1), recurrence: "once")
  end

  def test_a_yearly_bill_falls_due_in_the_same_month_of_each_year
    assert_equal Date.new(2028, 1, 10), due_on(Date.new(2028, 1, 1), recurrence: "yearly")
    assert_nil due_on(Date.new(2027, 7, 1), recurrence: "yearly")
    assert_nil due_on(Date.new(2028, 2, 1), recurrence: "yearly")
  end

  def test_the_last_occurrence_is_the_one_on_or_before_the_end_date
    ends_on = Date.new(2027, 3, 10)

    assert_equal Date.new(2027, 3, 10), due_on(Date.new(2027, 3, 1), ends_on: ends_on)
    assert_nil due_on(Date.new(2027, 4, 1), ends_on: ends_on)
    # Ending on the 9th leaves March out: its due date would be the 10th.
    assert_nil due_on(Date.new(2027, 3, 1), ends_on: Date.new(2027, 3, 9))
  end
end
