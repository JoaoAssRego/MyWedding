# frozen_string_literal: true

# Converts how an account is paid (a share of the CDI, or a fixed yearly rate)
# into a rate per business day. Rates are Floats on purpose: they only feed
# estimates of the future. Amounts of money stay Integers of cents.
module YieldRate
  BUSINESS_DAYS_PER_YEAR = 252

  # yield_kind: "none", "cdi_percent" (rate_bps = share of the CDI, 10000 = 100%)
  # or "fixed_annual" (rate_bps = yearly rate, 1200 = 12%).
  # cdi_daily_rate: CDI per business day as a fraction (0.00055 = 0.055% a day).
  def self.daily(yield_kind:, rate_bps:, cdi_daily_rate:)
    case yield_kind
    when "cdi_percent" then cdi_daily_rate * rate_bps / 10_000.0
    when "fixed_annual" then annual_to_daily(rate_bps / 10_000.0)
    else 0.0
    end
  end

  def self.annual_to_daily(annual_rate)
    ((1 + annual_rate)**(1.0 / BUSINESS_DAYS_PER_YEAR)) - 1
  end

  def self.daily_to_annual(daily_rate)
    ((1 + daily_rate)**BUSINESS_DAYS_PER_YEAR) - 1
  end

  # Yield of a balance over a number of business days, rounded down to the
  # cent: an estimate should never promise a cent it may not deliver.
  def self.yield_cents(balance_cents:, daily_rate:, business_days:)
    return 0 unless balance_cents.positive? && daily_rate.positive? && business_days.positive?

    (balance_cents * (((1 + daily_rate)**business_days) - 1)).floor
  end
end
