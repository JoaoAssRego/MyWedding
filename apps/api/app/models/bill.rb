# An expense of the month that has nothing to do with a vendor of the wedding:
# rent, the card invoice, a loan, a subscription. A bill is a rule; the months
# it falls due come from BillSchedule, and what happened in one particular
# month is a BillOccurrence.
class Bill < ApplicationRecord
  include TenantScoped
  include Auditable
  include HasMoney

  CATEGORIES = %w[housing utilities food transport health education subscriptions card debt leisure personal
    other].freeze
  RECURRENCES = %w[once monthly yearly].freeze

  has_many :bill_occurrences, dependent: :destroy

  money :amount

  normalizes :description, with: ->(description) { description.strip }

  validates :description, presence: true, length: { maximum: 120 }
  validates :category, inclusion: { in: CATEGORIES }
  validates :recurrence, inclusion: { in: RECURRENCES }
  validates :amount_cents, numericality: { only_integer: true, greater_than: 0, less_than_or_equal_to: MAX_CENTS }
  validates :first_due_on, presence: true
  validates :notes, length: { maximum: 2000 }
  validate :ends_after_it_starts

  # The day the bill falls due in the month, or nil when it does not.
  def due_on_in(month)
    BillSchedule.due_on(recurrence: recurrence, first_due_on: first_due_on, ends_on: ends_on, month: month)
  end

  private

  def ends_after_it_starts
    errors.add(:ends_on, :before_start) if ends_on && first_due_on && ends_on < first_due_on
  end
end
