# A file kept in object storage (a signed contract, a receipt). The bytes
# never pass through the API: the browser uploads and downloads them with
# short-lived presigned URLs.
class Attachment < ApplicationRecord
  include TenantScoped
  include Auditable

  MAX_BYTES = 25.megabytes
  CONTENT_TYPES = %w[application/pdf image/jpeg image/png image/webp image/heic].freeze

  belongs_to :contract, optional: true
  belongs_to :payment, optional: true
  belongs_to :uploaded_by, class_name: "User", optional: true

  before_validation :assign_storage_key, on: :create

  validates :filename, presence: true, length: { maximum: 200 }
  validates :content_type, inclusion: { in: CONTENT_TYPES, message: :unsupported_type }
  validates :byte_size, numericality: { only_integer: true, greater_than: 0, less_than_or_equal_to: MAX_BYTES }
  validates :status, inclusion: { in: %w[pending uploaded] }
  validate :exactly_one_owner

  scope :uploaded, -> { where(status: "uploaded") }

  def uploaded? = status == "uploaded"

  def audit_summary = filename

  private

  # The key never contains the original filename: it is unguessable, and
  # nothing a user typed ends up in a storage path.
  def assign_storage_key
    self.storage_key ||= "weddings/#{wedding_id || Current.wedding&.id}/#{SecureRandom.uuid}"
  end

  def exactly_one_owner
    owners = [ contract_id, payment_id ].compact.size
    return errors.add(:base, :single_owner) unless owners == 1

    errors.add(:contract, :invalid) if contract_id.present? && contract.nil?
    errors.add(:payment, :invalid) if payment_id.present? && payment.nil?
  end
end
