# Money entering or leaving an account that is not a payment to a vendor:
# a deposit of savings, a withdrawal.
#
# Some entries are the cash side of something else: moving money into or out
# of an investment, or paying a bill of the month. Those are written and
# removed by the service that owns them (Investments::Ledger,
# Bills::Occurrences), never edited on their own.
class AccountEntry < ApplicationRecord
  include TenantScoped
  include Auditable
  include HasMoney

  KINDS = %w[deposit withdrawal].freeze

  belongs_to :account
  has_one :statement_line, dependent: :nullify
  has_one :investment_entry
  has_one :bill_occurrence

  money :amount

  validates :kind, inclusion: { in: KINDS }
  validates :amount_cents, numericality: { only_integer: true, greater_than: 0, less_than_or_equal_to: MAX_CENTS }
  validates :occurred_on, presence: true
  validates :description, length: { maximum: 200 }

  def signed_cents
    kind == "deposit" ? amount_cents : -amount_cents
  end

  # What this entry is the cash side of: "investment", "bill" or nil.
  def origin
    return "investment" if investment_entry
    return "bill" if bill_occurrence

    nil
  end

  def audit_summary = description.presence || (kind == "deposit" ? "Depósito" : "Retirada")
end
