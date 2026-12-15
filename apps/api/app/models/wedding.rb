class Wedding < ApplicationRecord
  has_many :memberships, dependent: :destroy
  has_many :users, through: :memberships
  has_many :invitations, dependent: :destroy

  normalizes :name, with: ->(name) { name.strip }
  normalizes :slug, with: ->(slug) { slug.strip.downcase }

  before_validation :assign_slug, on: :create

  validates :name, presence: true, length: { maximum: 120 }
  validates :slug, presence: true, uniqueness: true, length: { maximum: 80 },
    format: { with: /\A[a-z0-9]+(-[a-z0-9]+)*\z/, message: :invalid_slug }
  validates :alert_days_ahead, numericality: { only_integer: true, in: 1..60 }
  validates :manual_cdi_annual_bps, numericality: { only_integer: true, in: 0..10_000 }, allow_nil: true
  validates :monthly_income_cents, allow_nil: true, numericality: {
    only_integer: true, greater_than_or_equal_to: 0, less_than_or_equal_to: HasMoney::MAX_CENTS
  }
  validates :public_headline, :venue_name, length: { maximum: 200 }
  validates :public_message, :venue_address, length: { maximum: 2000 }

  def days_until(today = Date.current)
    wedding_date && (wedding_date - today).to_i
  end

  private

  # "Ana & Bruno" -> "ana-bruno", then "ana-bruno-2" if taken.
  def assign_slug
    return if slug.present?

    base = name.to_s.parameterize.presence || "casamento"
    candidate = base
    suffix = 1
    candidate = "#{base}-#{suffix += 1}" while Wedding.exists?(slug: candidate)
    self.slug = candidate
  end
end
