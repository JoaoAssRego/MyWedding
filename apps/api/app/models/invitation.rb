# An invitation to join a wedding. Like a session, only the digest of the
# token is stored; the raw token travels once, in the e-mail link.
class Invitation < ApplicationRecord
  LIFETIME = 14.days

  belongs_to :wedding
  belongs_to :invited_by, class_name: "User"

  normalizes :email, with: ->(email) { email.strip.downcase }

  validates :email, presence: true, format: { with: URI::MailTo::EMAIL_REGEXP }, length: { maximum: 254 }
  validates :role, inclusion: { in: Membership::ROLES }
  validates :email, uniqueness: { scope: :wedding_id, conditions: -> { where(accepted_at: nil) },
    message: :already_invited }
  validate :not_a_member_yet, on: :create

  scope :pending, -> { where(accepted_at: nil).where(expires_at: Time.current..) }

  def self.issue!(wedding:, invited_by:, email:, role: "member")
    token = SecureRandom.urlsafe_base64(32)
    invitation = create!(
      wedding: wedding, invited_by: invited_by, email: email, role: role,
      token_digest: Session.digest(token), expires_at: LIFETIME.from_now
    )
    [ invitation, token ]
  end

  def self.find_pending_by_token(token)
    return nil if token.blank?

    pending.find_by(token_digest: Session.digest(token))
  end

  def accept!(user)
    transaction do
      membership = wedding.memberships.find_or_create_by!(user: user) { |new_one| new_one.role = role }
      update!(accepted_at: Time.current)
      membership
    end
  end

  private

  def not_a_member_yet
    return unless wedding && email.present?

    errors.add(:email, :already_member) if wedding.users.exists?(email: email)
  end
end
