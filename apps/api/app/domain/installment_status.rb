# frozen_string_literal: true

# The status of an installment is derived, never stored: it follows from how
# much was allocated to it and from the calendar. A status column would be a
# second source of truth, and the two would drift.
module InstallmentStatus
  PENDING = "pending"
  PARTIAL = "partial"
  PAID = "paid"
  OVERDUE = "overdue"
  ALL = [ PENDING, PARTIAL, PAID, OVERDUE ].freeze

  # Paid wins over everything; an unpaid installment past its due date is
  # overdue even when part of it was paid (paid_cents says how much).
  def self.derive(amount_cents:, paid_cents:, due_on:, today:)
    return PAID if paid_cents >= amount_cents
    return OVERDUE if due_on < today
    return PARTIAL if paid_cents.positive?

    PENDING
  end
end
