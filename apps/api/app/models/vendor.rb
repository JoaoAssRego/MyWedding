# Who does a job, hired or still being compared. quoted_cents is what they asked
# for it: a figure to compare with the budget, never part of what is committed.
class Vendor < ApplicationRecord
  include TenantScoped
  include Auditable
  include HasMoney

  belongs_to :category, optional: true
  has_many :contracts, dependent: :restrict_with_error
  has_many :payments, dependent: :nullify

  money :quoted

  normalizes :name, with: ->(name) { name.strip }
  normalizes :email, with: ->(email) { email.strip.downcase.presence }

  validates :name, presence: true, length: { maximum: 120 }
  validates :email, format: { with: URI::MailTo::EMAIL_REGEXP }, allow_nil: true
  validates :contact_name, :phone, :document, length: { maximum: 120 }
  validates :notes, length: { maximum: 5000 }
  validates :quoted_cents, allow_nil: true, numericality: {
    only_integer: true, greater_than: 0, less_than_or_equal_to: MAX_CENTS
  }
  validate :category_belongs_to_wedding

  private

  def category_belongs_to_wedding
    errors.add(:category, :invalid) if category_id.present? && category.nil?
  end
end
