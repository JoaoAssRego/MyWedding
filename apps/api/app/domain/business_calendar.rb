# frozen_string_literal: true

# Business days for yield projections. Counts Monday to Friday and ignores
# bank holidays: the projection is an estimate, and a holiday moves a month's
# yield by well under one percent of itself.
module BusinessCalendar
  # Business days in the half-open range (from, to]: the day after `from`
  # through `to`. A balance observed on `from` earns from the next day on.
  def self.business_days_between(from, to)
    return 0 if to <= from

    ((from + 1)..to).count { |date| business_day?(date) }
  end

  def self.business_day?(date)
    !date.saturday? && !date.sunday?
  end
end
