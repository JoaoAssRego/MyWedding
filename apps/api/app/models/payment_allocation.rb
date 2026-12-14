# How much of a payment settles a given installment.
class PaymentAllocation < ApplicationRecord
  include TenantScoped
  include HasMoney

  belongs_to :payment
  belongs_to :installment

  money :amount

  validates :amount_cents, numericality: { only_integer: true, greater_than: 0, less_than_or_equal_to: MAX_CENTS }
  validates :installment_id, uniqueness: { scope: :payment_id }
end
