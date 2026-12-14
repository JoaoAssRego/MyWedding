module Reports
  # Which CDI the projection uses, and where it came from:
  #
  #   bcb     the Central Bank series is fresh: average of the last days
  #   manual  the series is missing or stale: the rate typed in the settings
  #   stale   no manual rate either: the last days we have, however old
  #   none    nothing at all: CDI-linked accounts project no yield
  module Cdi
    Rate = Data.define(:daily_rate, :source, :as_of) do
      def annual_rate = YieldRate.daily_to_annual(daily_rate)
    end

    def self.call(wedding:, today: Date.current)
      calibrated = CdiRate.calibrated_daily_rate
      latest = CdiRate.latest_date
      return Rate.new(daily_rate: calibrated, source: "bcb", as_of: latest) if calibrated && CdiRate.fresh?(today)

      if wedding.manual_cdi_annual_bps
        manual = YieldRate.annual_to_daily(wedding.manual_cdi_annual_bps / 10_000.0)
        return Rate.new(daily_rate: manual, source: "manual", as_of: nil)
      end
      return Rate.new(daily_rate: calibrated, source: "stale", as_of: latest) if calibrated

      Rate.new(daily_rate: 0.0, source: "none", as_of: nil)
    end
  end
end
