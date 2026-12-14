# The CDI published by the Central Bank (SGS series 12), in percent per
# business day. Shared market data, not tenant data.
class CdiRate < ApplicationRecord
  # How many recent business days calibrate the projection.
  CALIBRATION_WINDOW = 21
  # Older than this, the series is considered unavailable and the wedding's
  # manual rate takes over.
  STALE_AFTER = 15.days

  validates :date, presence: true, uniqueness: true
  validates :daily_rate_percent, numericality: { greater_than_or_equal_to: 0, less_than: 1 }

  scope :recent, -> { order(date: :desc).limit(CALIBRATION_WINDOW) }

  def self.latest_date = maximum(:date)

  def self.fresh?(today = Date.current)
    latest = latest_date
    latest.present? && latest >= today - STALE_AFTER
  end

  # Average of the last published days, as a fraction per business day
  # (0.00055 = 0.055% a day). nil when the series is empty.
  def self.calibrated_daily_rate
    rates = recent.pluck(:daily_rate_percent)
    return nil if rates.empty?

    (rates.sum / rates.size / 100).to_f
  end
end
