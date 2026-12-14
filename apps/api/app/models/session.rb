# A login. The browser holds a random token in an httpOnly cookie; the
# database holds only its SHA-256 digest, so a leaked table cannot be replayed.
class Session < ApplicationRecord
  LIFETIME = 30.days

  belongs_to :user
  belongs_to :wedding, optional: true

  scope :active, -> { where(expires_at: Time.current..) }
  scope :expired, -> { where(expires_at: ...Time.current) }

  # Returns the session and the raw token; the token exists only here.
  def self.start!(user:, wedding:, user_agent: nil, ip_address: nil)
    token = SecureRandom.urlsafe_base64(32)
    session = create!(
      user: user, wedding: wedding, token_digest: digest(token), expires_at: LIFETIME.from_now,
      user_agent: user_agent.to_s.truncate(300).presence, ip_address: ip_address
    )
    [ session, token ]
  end

  def self.find_by_token(token)
    return nil if token.blank?

    active.find_by(token_digest: digest(token))
  end

  def self.digest(token)
    OpenSSL::Digest::SHA256.hexdigest(token)
  end
end
