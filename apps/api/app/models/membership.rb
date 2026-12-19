class Membership < ApplicationRecord
  ROLES = %w[owner member].freeze

  belongs_to :user
  belongs_to :wedding

  # Someone who stops administering the wedding takes their salary out of the
  # couple's income (docs/adr/0013).
  before_validation :forget_salary, if: -> { role_changed? && !owner? }

  validates :role, inclusion: { in: ROLES }
  validates :user_id, uniqueness: { scope: :wedding_id }
  validates :monthly_salary_cents, allow_nil: true, numericality: {
    only_integer: true, greater_than_or_equal_to: 0, less_than_or_equal_to: HasMoney::MAX_CENTS
  }
  validates :monthly_salary_cents, absence: { message: :salary_only_for_owners }, unless: :owner?

  scope :owners, -> { where(role: "owner") }

  def owner? = role == "owner"

  def last_owner?
    owner? && !wedding.memberships.owners.where.not(id: id).exists?
  end

  private

  def forget_salary
    self.monthly_salary_cents = nil
  end
end
