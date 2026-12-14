# Money entering or leaving an account that is not a payment to a vendor:
# a deposit of savings, a withdrawal.
class AccountEntry < ApplicationRecord
  include TenantScoped
  include Auditable
  include HasMoney

  KINDS = %w[deposit withdrawal].freeze

  belongs_to :account
  has_one :statement_line, dependent: :nullify

  money :amount

  validates :kind, inclusion: { in: KINDS }
  validates :amount_cents, numericality: { only_integer: true, greater_than: 0, less_than_or_equal_to: MAX_CENTS }
  validates :occurred_on, presence: true
  validates :description, length: { maximum: 200 }

  def signed_cents
    kind == "deposit" ? amount_cents : -amount_cents
  end

  def audit_summary = description.presence || (kind == "deposit" ? "Depósito" : "Retirada")
end
