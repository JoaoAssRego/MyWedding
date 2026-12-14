# A balance read from the bank on a given day: a fact, not a computation.
class BalanceSnapshot < ApplicationRecord
  include TenantScoped
  include Auditable

  belongs_to :account

  validates :observed_on, presence: true, uniqueness: { scope: :account_id }
  validates :balance_cents, numericality: {
    only_integer: true, greater_than_or_equal_to: -HasMoney::MAX_CENTS, less_than_or_equal_to: HasMoney::MAX_CENTS
  }
  validates :note, length: { maximum: 200 }
  validate :not_in_the_future

  def audit_summary = "Saldo em #{observed_on && I18n.l(observed_on)}"

  private

  def not_in_the_future
    errors.add(:observed_on, :in_the_future) if observed_on && observed_on > Date.current
  end
end
