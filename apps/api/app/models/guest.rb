# Someone invited to the wedding. party_size is how many people the invitation
# covers; confirmed_count is how many of them said they are coming.
class Guest < ApplicationRecord
  include TenantScoped
  include Auditable

  RSVP_STATUSES = %w[pending confirmed declined].freeze
  # No 0/O or 1/I/L: the code is read from paper and typed on a phone.
  CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789".chars.freeze

  normalizes :name, with: ->(name) { name.strip }
  normalizes :email, with: ->(email) { email.strip.downcase.presence }
  normalizes :invite_code, with: ->(code) { code.strip.upcase }

  before_validation :assign_invite_code, on: :create

  validates :name, presence: true, length: { maximum: 120 }
  validates :email, format: { with: URI::MailTo::EMAIL_REGEXP }, allow_nil: true
  validates :phone, :group_name, length: { maximum: 80 }
  validates :party_size, numericality: { only_integer: true, in: 1..20 }
  validates :rsvp_status, inclusion: { in: RSVP_STATUSES }
  validates :confirmed_count, numericality: { only_integer: true, greater_than_or_equal_to: 0 }, allow_nil: true
  validates :invite_code, presence: true, uniqueness: { scope: :wedding_id }
  validates :message, length: { maximum: 1000 }
  validates :notes, length: { maximum: 2000 }
  validate :confirmed_count_within_party

  def respond!(status:, confirmed_count: nil, message: nil)
    count = status == "confirmed" ? (confirmed_count || party_size) : 0
    update!(rsvp_status: status, confirmed_count: count, message: message.presence, responded_at: Time.current)
  end

  private

  def assign_invite_code
    self.invite_code ||= Array.new(6) { CODE_ALPHABET.sample(random: SecureRandom) }.join
  end

  def confirmed_count_within_party
    return if confirmed_count.nil? || party_size.nil?

    errors.add(:confirmed_count, :exceeds_party) if confirmed_count > party_size
  end
end
