# frozen_string_literal: true

require "test_helper"

class YieldRateTest < Minitest::Test
  CDI_DAILY = 0.00055

  def test_an_account_without_yield_has_rate_zero
    assert_equal 0.0, YieldRate.daily(yield_kind: "none", rate_bps: 10_000, cdi_daily_rate: CDI_DAILY)
  end

  def test_a_share_of_the_cdi_scales_the_daily_rate
    assert_in_delta CDI_DAILY, YieldRate.daily(yield_kind: "cdi_percent", rate_bps: 10_000, cdi_daily_rate: CDI_DAILY)
    assert_in_delta CDI_DAILY * 1.1,
      YieldRate.daily(yield_kind: "cdi_percent", rate_bps: 11_000, cdi_daily_rate: CDI_DAILY)
  end

  def test_a_fixed_yearly_rate_compounds_back_to_itself_over_252_days
    daily = YieldRate.daily(yield_kind: "fixed_annual", rate_bps: 1_200, cdi_daily_rate: CDI_DAILY)

    assert_in_delta 0.12, YieldRate.daily_to_annual(daily), 1e-9
  end

  def test_yield_is_rounded_down_to_the_cent
    # 1000.00 at 0.055% for one day is 0.55 exactly; for two days, 1.1003025.
    assert_equal 55, YieldRate.yield_cents(balance_cents: 1_000_00, daily_rate: CDI_DAILY, business_days: 1)
    assert_equal 110, YieldRate.yield_cents(balance_cents: 1_000_00, daily_rate: CDI_DAILY, business_days: 2)
  end

  def test_a_negative_balance_earns_nothing
    assert_equal 0, YieldRate.yield_cents(balance_cents: -500_00, daily_rate: CDI_DAILY, business_days: 20)
  end
end
