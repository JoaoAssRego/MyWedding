class Category < ApplicationRecord
  include TenantScoped
  include Auditable

  has_many :budget_lines, dependent: :destroy
  has_many :contracts, dependent: :restrict_with_error
  has_many :vendors, dependent: :nullify
  has_many :payments, dependent: :nullify

  normalizes :name, with: ->(name) { name.strip }

  validates :name, presence: true, length: { maximum: 80 },
    uniqueness: { scope: :wedding_id, case_sensitive: false }
end
