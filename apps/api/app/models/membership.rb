class Membership < ApplicationRecord
  ROLES = %w[owner member].freeze

  belongs_to :user
  belongs_to :wedding

  validates :role, inclusion: { in: ROLES }
  validates :user_id, uniqueness: { scope: :wedding_id }

  scope :owners, -> { where(role: "owner") }

  def owner? = role == "owner"

  def last_owner?
    owner? && !wedding.memberships.owners.where.not(id: id).exists?
  end
end
