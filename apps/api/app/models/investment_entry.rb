# One line of an investment's ledger.
#
#   deposit     money put in (amount > 0)
#   withdrawal  money taken out (amount > 0)
#   yield       what the investment earned, or lost, since the last look
#               (signed, never zero)
#
# A deposit or a withdrawal that moved the account's cash points at the
# account entry it created. Entries are written by Investments::Ledger, which
# keeps the two sides together.
class InvestmentEntry < ApplicationRecord
  include TenantScoped
  include Auditable
  include HasMoney

  KINDS = %w[deposit withdrawal yield].freeze
  MOVEMENTS = %w[deposit withdrawal].freeze
  # The effect of a row on the balance, for SUM().
  SIGNED_SQL = Arel.sql("CASE kind WHEN 'withdrawal' THEN -amount_cents ELSE amount_cents END").freeze

  belongs_to :investment
  belongs_to :account_entry, optional: true

  validates :kind, inclusion: { in: KINDS }
  validates :amount_cents, numericality: {
    only_integer: true, greater_than_or_equal_to: -MAX_CENTS, less_than_or_equal_to: MAX_CENTS
  }
  validates :amount_cents, numericality: { greater_than: 0 }, if: -> { MOVEMENTS.include?(kind) }
  validates :amount_cents, numericality: { other_than: 0 }, if: -> { kind == "yield" }
  validates :occurred_on, presence: true
  validates :description, length: { maximum: 200 }

  def signed_cents
    kind == "withdrawal" ? -amount_cents : amount_cents
  end

  def audit_summary
    description.presence || { "deposit" => "Aporte", "withdrawal" => "Resgate", "yield" => "Rendimento" }[kind]
  end
end
