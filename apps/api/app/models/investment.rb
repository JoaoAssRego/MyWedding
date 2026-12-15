# Money put to work inside an account: a CDB, a Tesouro bond, a savings box.
# The account says where it is; the investment says how much is there, what it
# yields and how much the couple adds to it every month.
#
# The balance is never stored: it is the sum of the investment's entries (see
# Reports::InvestmentBalances).
class Investment < ApplicationRecord
  include TenantScoped
  include Auditable
  include HasMoney

  KINDS = %w[cdb lci_lca treasury fund savings stocks other].freeze
  YIELD_KINDS = %w[none cdi_percent fixed_annual].freeze

  belongs_to :account
  has_many :investment_entries, dependent: :destroy

  money :monthly_contribution

  normalizes :name, with: ->(name) { name.strip }

  validates :name, presence: true, length: { maximum: 80 }
  validates :kind, inclusion: { in: KINDS }
  validates :yield_kind, inclusion: { in: YIELD_KINDS }
  validates :yield_rate_bps, numericality: { only_integer: true, in: 0..100_000 }
  validates :monthly_contribution_cents, numericality: {
    only_integer: true, greater_than_or_equal_to: 0, less_than_or_equal_to: MAX_CENTS
  }

  # Deleting takes the ledger with it. That is fine while the ledger only
  # talks about the investment itself; once an entry moved the account's cash,
  # deleting would leave that movement pointing at nothing.
  before_destroy :refuse_when_it_moved_cash, prepend: true

  scope :active, -> { where(archived_at: nil) }

  def archived? = archived_at.present?

  private

  def refuse_when_it_moved_cash
    return unless investment_entries.where.not(account_entry_id: nil).exists?

    errors.add(:base, :moved_cash)
    throw :abort
  end
end
