# Planned spend. A category can have several lines ("Flores", "Iluminação");
# the category's planned amount is their sum.
class BudgetLine < ApplicationRecord
  include TenantScoped
  include Auditable
  include HasMoney

  belongs_to :category

  money :planned

  validates :description, presence: true, length: { maximum: 200 }
  validates :planned_cents, numericality: {
    only_integer: true, greater_than_or_equal_to: 0, less_than_or_equal_to: MAX_CENTS
  }
end
