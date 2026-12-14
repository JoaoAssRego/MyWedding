# What was agreed with a vendor. The installments are rows of their own, and
# their amounts always add up to total_cents — Contracts::Schedule is the only
# place that writes them, and it checks the sum inside the same transaction.
class Contract < ApplicationRecord
  include TenantScoped
  include Auditable
  include HasMoney

  belongs_to :vendor
  belongs_to :category
  has_many :installments, -> { order(:number) }, dependent: :destroy, inverse_of: :contract
  has_many :attachments, dependent: :restrict_with_error

  money :total

  validates :description, presence: true, length: { maximum: 200 }
  validates :total_cents, numericality: { only_integer: true, greater_than: 0, less_than_or_equal_to: MAX_CENTS }
  validates :notes, length: { maximum: 5000 }

  def audit_summary = description
end
