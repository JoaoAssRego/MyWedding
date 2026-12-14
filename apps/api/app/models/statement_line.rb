# One movement of an imported bank statement. Reconciled when it points at the
# payment or the account entry it corresponds to; ignored when the couple says
# it has nothing to do with the wedding.
class StatementLine < ApplicationRecord
  include TenantScoped

  belongs_to :statement_import
  belongs_to :account
  belongs_to :payment, optional: true
  belongs_to :account_entry, optional: true

  validates :posted_on, :fingerprint, presence: true
  validates :amount_cents, numericality: { only_integer: true, other_than: 0 }

  scope :unresolved, -> { where(payment_id: nil, account_entry_id: nil, ignored_at: nil) }

  def debit? = amount_cents.negative?

  def state
    return "matched" if payment_id || account_entry_id
    return "ignored" if ignored_at

    "pending"
  end
end
