require "test_helper"

class InvestmentLedgerTest < ActiveSupport::TestCase
  TODAY = Date.new(2027, 1, 15)

  setup do
    travel_to Time.zone.local(2027, 1, 15, 12)
    @wedding, = create_wedding
  end

  def balance_of(investment)
    Reports::InvestmentBalances.call(wedding: @wedding, on: TODAY).fetch(investment.id)
  end

  def cash_of(account)
    Reports::AccountBalances.call(wedding: @wedding, on: TODAY).fetch(account.id).balance_cents
  end

  test "a deposit through the account takes the money out of its cash" do
    in_wedding(@wedding) do
      account = create_account(balance_cents: 5_000_00)
      investment = create_investment(account: account)

      entry = Investments::Ledger.move!(investment: investment, kind: "deposit", amount_cents: 1_500_00,
        occurred_on: Date.new(2027, 1, 10))

      assert_equal 1_500_00, balance_of(investment).balance_cents
      assert_equal 3_500_00, cash_of(account)
      assert_equal "withdrawal", entry.account_entry.kind
      assert_equal "Aplicação em Caixinha", entry.account_entry.description
      # Money only changed places.
      assert_equal 5_000_00, balance_of(investment).balance_cents + cash_of(account)
    end
  end

  test "a withdrawal through the account puts the money back in its cash" do
    in_wedding(@wedding) do
      account = create_account(balance_cents: 1_000_00)
      investment = create_investment(account: account, balance_cents: 8_000_00)

      entry = Investments::Ledger.move!(investment: investment, kind: "withdrawal", amount_cents: 3_000_00,
        occurred_on: Date.new(2027, 1, 12))

      assert_equal 5_000_00, balance_of(investment).balance_cents
      assert_equal 4_000_00, cash_of(account)
      assert_equal "deposit", entry.account_entry.kind
    end
  end

  test "a movement that does not go through the account leaves its cash alone" do
    in_wedding(@wedding) do
      account = create_account(balance_cents: 1_000_00)
      investment = create_investment(account: account)

      entry = Investments::Ledger.move!(investment: investment, kind: "deposit", amount_cents: 700_00,
        occurred_on: TODAY, through_account: false)

      assert_nil entry.account_entry
      assert_equal 1_000_00, cash_of(account)
      assert_equal 0, AccountEntry.count
    end
  end

  test "withdrawing more than the investment holds is refused and nothing is written" do
    in_wedding(@wedding) do
      account = create_account(balance_cents: 1_000_00)
      investment = create_investment(account: account, balance_cents: 500_00)

      error = assert_raises(ApplicationError) do
        Investments::Ledger.move!(investment: investment, kind: "withdrawal", amount_cents: 500_01, occurred_on: TODAY)
      end

      assert_equal "insufficient_balance", error.code
      assert_match "R$ 0,01", error.message
      assert_equal 500_00, balance_of(investment).balance_cents
      assert_equal 0, AccountEntry.count
    end
  end

  test "a withdrawal dated before the money arrived is refused even when today's balance covers it" do
    in_wedding(@wedding) do
      investment = create_investment
      Investments::Ledger.move!(investment: investment, kind: "deposit", amount_cents: 900_00,
        occurred_on: Date.new(2027, 1, 10), through_account: false)

      error = assert_raises(ApplicationError) do
        Investments::Ledger.move!(investment: investment, kind: "withdrawal", amount_cents: 100_00,
          occurred_on: Date.new(2027, 1, 5), through_account: false)
      end

      assert_equal "insufficient_balance", error.code
    end
  end

  test "an amount that is not positive is a validation error, and no cash moves" do
    in_wedding(@wedding) do
      investment = create_investment(account: create_account(balance_cents: 100_00))

      assert_raises(ActiveRecord::RecordInvalid) do
        Investments::Ledger.move!(investment: investment, kind: "deposit", amount_cents: 0, occurred_on: TODAY)
      end
      assert_equal 0, AccountEntry.count
    end
  end

  test "yield is not a movement" do
    in_wedding(@wedding) do
      error = assert_raises(ApplicationError) do
        Investments::Ledger.move!(investment: create_investment, kind: "yield", amount_cents: 100, occurred_on: TODAY)
      end
      assert_equal "invalid_kind", error.code
    end
  end

  test "the value read at the bank becomes yield: the difference from the ledger" do
    in_wedding(@wedding) do
      investment = create_investment(balance_cents: 10_000_00)

      entry = Investments::Ledger.set_value!(investment: investment, value_cents: 10_230_00, observed_on: TODAY)

      assert_equal "yield", entry.kind
      assert_equal 230_00, entry.amount_cents
      balance = balance_of(investment)
      assert_equal 10_230_00, balance.balance_cents
      assert_equal 230_00, balance.earned_cents
      assert_equal TODAY, balance.valued_on
    end
  end

  test "a value below the ledger is a loss, recorded as negative yield" do
    in_wedding(@wedding) do
      investment = create_investment(balance_cents: 10_000_00)

      entry = Investments::Ledger.set_value!(investment: investment, value_cents: 9_400_00, observed_on: TODAY)

      assert_equal(-600_00, entry.amount_cents)
      assert_equal(-600_00, balance_of(investment).earned_cents)
    end
  end

  test "a value equal to the ledger writes nothing" do
    in_wedding(@wedding) do
      investment = create_investment(balance_cents: 10_000_00)

      assert_nil Investments::Ledger.set_value!(investment: investment, value_cents: 10_000_00, observed_on: TODAY)
      assert_equal 1, investment.investment_entries.count
    end
  end

  test "the value is compared with the ledger on the day it was read" do
    in_wedding(@wedding) do
      investment = create_investment(balance_cents: 10_000_00)
      Investments::Ledger.move!(investment: investment, kind: "deposit", amount_cents: 2_000_00,
        occurred_on: Date.new(2027, 1, 14), through_account: false)

      # Read on the 12th, before the deposit of the 14th.
      entry = Investments::Ledger.set_value!(investment: investment, value_cents: 10_100_00,
        observed_on: Date.new(2027, 1, 12))

      assert_equal 100_00, entry.amount_cents
      assert_equal 12_100_00, balance_of(investment).balance_cents
    end
  end

  test "a value in the future is refused" do
    in_wedding(@wedding) do
      error = assert_raises(ApplicationError) do
        Investments::Ledger.set_value!(investment: create_investment, value_cents: 1, observed_on: TODAY + 1)
      end
      assert_equal "invalid_date", error.code
    end
  end

  test "removing a movement takes its account entry with it" do
    in_wedding(@wedding) do
      account = create_account(balance_cents: 5_000_00)
      investment = create_investment(account: account)
      entry = Investments::Ledger.move!(investment: investment, kind: "deposit", amount_cents: 1_500_00,
        occurred_on: Date.new(2027, 1, 10))

      Investments::Ledger.remove!(entry)

      assert_equal 0, balance_of(investment).balance_cents
      assert_equal 5_000_00, cash_of(account)
      assert_equal 0, AccountEntry.count
    end
  end

  test "a deposit cannot be removed after part of it was withdrawn" do
    in_wedding(@wedding) do
      investment = create_investment
      deposit = Investments::Ledger.move!(investment: investment, kind: "deposit", amount_cents: 1_000_00,
        occurred_on: Date.new(2027, 1, 10), through_account: false)
      Investments::Ledger.move!(investment: investment, kind: "withdrawal", amount_cents: 400_00,
        occurred_on: Date.new(2027, 1, 12), through_account: false)

      error = assert_raises(ApplicationError) { Investments::Ledger.remove!(deposit) }

      assert_equal "insufficient_balance", error.code
      assert_equal 600_00, balance_of(investment).balance_cents
    end
  end
end
