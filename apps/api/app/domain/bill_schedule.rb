# frozen_string_literal: true

# When a bill falls due. Pure: a rule and a month in, a date (or nil) out.
#
# The day of the first due date is the due day from then on. A month that is
# too short takes its last day: a bill due on the 31st falls on 28 February
# and goes back to the 31st in March, because every date is computed from the
# first one, never from the month before.
module BillSchedule
  # recurrence: "once", "monthly" or "yearly"; first_due_on, ends_on: Date (ends_on may be nil);
  # month: any day of the month asked about.
  def self.due_on(recurrence:, first_due_on:, ends_on:, month:)
    months = months_between(first_due_on, month)
    return nil if months.negative?
    return nil if recurrence == "once" && months.positive?
    return nil if recurrence == "yearly" && months % 12 != 0

    date = first_due_on >> months
    return nil if ends_on && date > ends_on

    date
  end

  # The bill's due day in a month, whether or not the rule reaches it.
  def self.day_in(first_due_on:, month:)
    first_due_on >> months_between(first_due_on, month)
  end

  def self.months_between(from, to)
    ((to.year - from.year) * 12) + (to.month - from.month)
  end
  private_class_method :months_between
end
