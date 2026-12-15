# Where the money is: a bank, a broker, a wallet. The balance is the cash in
# it, and is never stored: it is the latest balance snapshot plus the movements
# after it (see Reports::AccountBalances). What is invested through the account
# lives apart, in its investments.
class Account < ApplicationRecord
  include TenantScoped
  include Auditable

  KINDS = %w[checking savings brokerage cash].freeze

  has_many :account_entries, dependent: :restrict_with_error
  has_many :balance_snapshots, dependent: :destroy
  has_many :investments, dependent: :restrict_with_error
  has_many :payments, dependent: :restrict_with_error
  has_many :statement_imports, dependent: :restrict_with_error

  normalizes :name, with: ->(name) { name.strip }

  validates :name, presence: true, length: { maximum: 80 }
  validates :institution, length: { maximum: 80 }
  validates :kind, inclusion: { in: KINDS }

  scope :active, -> { where(archived_at: nil) }

  def archived? = archived_at.present?
end
