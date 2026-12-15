# What happened to a bill in one month, when it differs from the rule: another
# amount, or a payment. A month with no row here is simply "expected, unpaid,
# for the bill's usual amount". Written by Bills::Occurrences.
class BillOccurrence < ApplicationRecord
  include TenantScoped
  include Auditable
  include HasMoney

  belongs_to :bill
  belongs_to :account_entry, optional: true

  money :amount

  validates :month, presence: true, uniqueness: { scope: :bill_id }
  validates :amount_cents, numericality: {
    only_integer: true, greater_than_or_equal_to: 0, less_than_or_equal_to: MAX_CENTS
  }
  validate :month_is_first_day
  validate :paid_on_not_in_the_future

  def paid? = paid_on.present?

  def audit_summary = "#{bill&.description} — #{month && I18n.l(month, format: '%m/%Y')}"

  private

  def month_is_first_day
    errors.add(:month, :invalid) if month && month.day != 1
  end

  def paid_on_not_in_the_future
    errors.add(:paid_on, :in_the_future) if paid_on && paid_on > Date.current
  end
end
