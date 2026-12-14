class Installment < ApplicationRecord
  include TenantScoped
  include Auditable
  include HasMoney

  belongs_to :contract
  has_many :payment_allocations, dependent: :restrict_with_error
  has_many :payments, through: :payment_allocations

  money :amount

  validates :number, numericality: { only_integer: true, greater_than_or_equal_to: 1 }
  validates :amount_cents, numericality: { only_integer: true, greater_than: 0, less_than_or_equal_to: MAX_CENTS }
  validates :due_on, presence: true

  # Adds paid_cents (the sum of allocations) to each row in one query, so a
  # list of installments does not run one SUM per line.
  scope :with_paid, lambda {
    select("installments.*, COALESCE(paid.cents, 0) AS paid_cents")
      .joins(<<~SQL.squish)
        LEFT JOIN (
          SELECT installment_id, SUM(amount_cents) AS cents
          FROM payment_allocations
          GROUP BY installment_id
        ) paid ON paid.installment_id = installments.id
      SQL
  }

  # Unpaid, fully or in part. Needs with_paid.
  scope :open, -> { where("COALESCE(paid.cents, 0) < installments.amount_cents") }

  # Uses the paid_cents loaded by with_paid when present; asks the database
  # otherwise.
  def paid_cents
    has_attribute?(:paid_cents) ? self[:paid_cents].to_i : payment_allocations.sum(:amount_cents)
  end

  def remaining_cents
    amount_cents - paid_cents
  end

  # Derived, never stored (see InstallmentStatus).
  def status(today = Date.current)
    InstallmentStatus.derive(amount_cents: amount_cents, paid_cents: paid_cents, due_on: due_on, today: today)
  end

  def audit_summary = "Parcela #{number}"
end
