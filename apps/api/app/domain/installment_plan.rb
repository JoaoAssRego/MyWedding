# frozen_string_literal: true

# Splits a contract total into dated installments. Pure: no database, no clock.
#
# The cents come from Money#split, so the remainder goes to the first
# installments and the sum is always exactly the total. Due dates keep the day
# of the first one; Date#>> clamps to the end of shorter months (31/01 -> 28/02)
# and each date is computed from the first, so a clamp never drifts.
module InstallmentPlan
  Entry = Data.define(:number, :amount, :due_on)

  MAX_COUNT = 120

  def self.build(total:, count:, first_due_on:, interval_months: 1)
    raise ArgumentError, "Total must be Money" unless total.is_a?(Money)
    raise ArgumentError, "First due date must be a Date" unless first_due_on.is_a?(Date)
    raise ArgumentError, "Count must be at most #{MAX_COUNT}" if count.is_a?(Integer) && count > MAX_COUNT
    unless interval_months.is_a?(Integer) && interval_months.between?(1, 12)
      raise ArgumentError, "Interval must be an Integer between 1 and 12 months"
    end

    total.split(count).map.with_index do |amount, index|
      Entry.new(number: index + 1, amount: amount, due_on: first_due_on >> (index * interval_months))
    end
  end
end
