# Where the money is. The balance is never stored: it is the latest balance
# snapshot plus the movements after it (see Reports::AccountBalances).
class Account < ApplicationRecord
  include TenantScoped
  include Auditable
  include HasMoney

  KINDS = %w[checking savings investment cash].freeze
  YIELD_KINDS = %w[none cdi_percent fixed_annual].freeze

  has_many :account_entries, dependent: :restrict_with_error
  has_many :balance_snapshots, dependent: :destroy
  has_many :payments, dependent: :restrict_with_error
  has_many :statement_imports, dependent: :restrict_with_error

  money :monthly_contribution

  normalizes :name, with: ->(name) { name.strip }

  validates :name, presence: true, length: { maximum: 80 }
  validates :institution, length: { maximum: 80 }
  validates :kind, inclusion: { in: KINDS }
  validates :yield_kind, inclusion: { in: YIELD_KINDS }
  validates :yield_rate_bps, numericality: { only_integer: true, in: 0..100_000 }
  validates :monthly_contribution_cents, numericality: {
    only_integer: true, greater_than_or_equal_to: 0, less_than_or_equal_to: MAX_CENTS
  }

  scope :active, -> { where(archived_at: nil) }

  def archived? = archived_at.present?
end
