# Money that left an account. A payment is not an installment: it is linked to
# installments through allocations, many-to-many. Whatever is not allocated is
# a direct expense, classified by the payment's own category.
class Payment < ApplicationRecord
  include TenantScoped
  include Auditable
  include HasMoney

  METHODS = %w[pix boleto card transfer cash other].freeze

  belongs_to :account
  belongs_to :vendor, optional: true
  belongs_to :category, optional: true
  has_many :payment_allocations, dependent: :destroy, inverse_of: :payment
  has_many :installments, through: :payment_allocations
  has_many :attachments, dependent: :restrict_with_error
  has_one :statement_line, dependent: :nullify

  money :amount

  validates :paid_on, presence: true
  validates :amount_cents, numericality: { only_integer: true, greater_than: 0, less_than_or_equal_to: MAX_CENTS }
  validates :payment_method, inclusion: { in: METHODS }
  validates :description, length: { maximum: 200 }
  validates :notes, length: { maximum: 5000 }
  validate :optional_references_belong_to_wedding

  # Everything Serialize.payment reads, loaded at once.
  scope :with_details, lambda {
    includes(:account, :vendor, :category, :statement_line,
      payment_allocations: { installment: { contract: :vendor } })
  }

  def allocated_cents
    payment_allocations.sum(&:amount_cents)
  end

  def unallocated_cents
    amount_cents - allocated_cents
  end

  def audit_summary = description.presence || "Pagamento de #{amount}"

  private

  def optional_references_belong_to_wedding
    errors.add(:vendor, :invalid) if vendor_id.present? && vendor.nil?
    errors.add(:category, :invalid) if category_id.present? && category.nil?
  end
end
