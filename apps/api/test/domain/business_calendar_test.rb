# frozen_string_literal: true

require "test_helper"

class BusinessCalendarTest < Minitest::Test
  def test_counts_weekdays_after_the_first_day_through_the_last
    # Friday 08/01/2027 -> Friday 15/01/2027: Mon, Tue, Wed, Thu, Fri.
    assert_equal 5, BusinessCalendar.business_days_between(Date.new(2027, 1, 8), Date.new(2027, 1, 15))
  end

  def test_a_weekend_has_no_business_day
    assert_equal 0, BusinessCalendar.business_days_between(Date.new(2027, 1, 8), Date.new(2027, 1, 10))
  end

  def test_an_empty_or_reversed_range_is_zero
    assert_equal 0, BusinessCalendar.business_days_between(Date.new(2027, 1, 8), Date.new(2027, 1, 8))
    assert_equal 0, BusinessCalendar.business_days_between(Date.new(2027, 1, 8), Date.new(2027, 1, 1))
  end
end
