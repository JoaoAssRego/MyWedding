require "test_helper"

class BillOccurrencesTest < ActiveSupport::TestCase
  JANUARY = Date.new(2027, 1, 1)

  setup do
    travel_to Time.zone.local(2027, 1, 15, 12)
    @wedding, = create_wedding
  end

  def cash_of(account)
    Reports::AccountBalances.call(wedding: @wedding, on: Date.current).fetch(account.id).balance_cents
  end

  test "a month with nothing to say has no row" do
    in_wedding(@wedding) do
      bill = create_bill(amount_cents: 1_800_00, first_due_on: Date.new(2027, 1, 5))

      assert_nil Bills::Occurrences.set!(bill: bill, month: JANUARY, amount_cents: 1_800_00)
      assert_equal 0, BillOccurrence.count
    end
  end

  test "another amount for one month is kept for that month only" do
    in_wedding(@wedding) do
      bill = create_bill(description: "Fatura do cartão", amount_cents: 1_800_00, first_due_on: Date.new(2027, 1, 20))

      occurrence = Bills::Occurrences.set!(bill: bill, month: Date.new(2027, 2, 14), amount_cents: 2_350_00)

      assert_equal Date.new(2027, 2, 1), occurrence.month
      assert_equal 2_350_00, occurrence.amount_cents
      refute occurrence.paid?
      assert_equal 1_800_00, bill.reload.amount_cents
    end
  end

  test "paying from an account withdraws the amount from it" do
    in_wedding(@wedding) do
      account = create_account(balance_cents: 5_000_00)
      bill = create_bill(description: "Aluguel", amount_cents: 1_800_00, first_due_on: Date.new(2027, 1, 5))

      occurrence = Bills::Occurrences.set!(bill: bill, month: JANUARY, amount_cents: 1_800_00,
        paid_on: Date.new(2027, 1, 5), account: account)

      assert occurrence.paid?
      assert_equal "withdrawal", occurrence.account_entry.kind
      assert_equal "Aluguel", occurrence.account_entry.description
      assert_equal 3_200_00, cash_of(account)
    end
  end

  test "paying without an account moves no cash" do
    in_wedding(@wedding) do
      bill = create_bill(first_due_on: Date.new(2027, 1, 5))

      occurrence = Bills::Occurrences.set!(bill: bill, month: JANUARY, amount_cents: 1_800_00,
        paid_on: Date.new(2027, 1, 5))

      assert occurrence.paid?
      assert_nil occurrence.account_entry
      assert_equal 0, AccountEntry.count
    end
  end

  test "changing a payment replaces its withdrawal instead of adding another" do
    in_wedding(@wedding) do
      account = create_account(balance_cents: 5_000_00)
      bill = create_bill(first_due_on: Date.new(2027, 1, 5))
      Bills::Occurrences.set!(bill: bill, month: JANUARY, amount_cents: 1_800_00, paid_on: Date.new(2027, 1, 5),
        account: account)

      Bills::Occurrences.set!(bill: bill, month: JANUARY, amount_cents: 1_750_00, paid_on: Date.new(2027, 1, 6),
        account: account)

      assert_equal [ 1_750_00 ], AccountEntry.pluck(:amount_cents)
      assert_equal 3_250_00, cash_of(account)
      assert_equal 1, BillOccurrence.count
    end
  end

  test "undoing a payment gives the cash back and forgets the month" do
    in_wedding(@wedding) do
      account = create_account(balance_cents: 5_000_00)
      bill = create_bill(first_due_on: Date.new(2027, 1, 5))
      Bills::Occurrences.set!(bill: bill, month: JANUARY, amount_cents: 1_800_00, paid_on: Date.new(2027, 1, 5),
        account: account)

      Bills::Occurrences.reset!(bill: bill, month: JANUARY)

      assert_equal 0, BillOccurrence.count
      assert_equal 0, AccountEntry.count
      assert_equal 5_000_00, cash_of(account)
    end
  end

  test "a month the bill does not reach is refused" do
    in_wedding(@wedding) do
      bill = create_bill(recurrence: "once", first_due_on: Date.new(2027, 1, 5))

      error = assert_raises(ApplicationError) do
        Bills::Occurrences.set!(bill: bill, month: Date.new(2027, 2, 1), amount_cents: 100)
      end
      assert_equal "not_due", error.code
    end
  end

  test "a payment dated in the future is refused, and no cash moves" do
    in_wedding(@wedding) do
      account = create_account(balance_cents: 5_000_00)
      bill = create_bill(first_due_on: Date.new(2027, 1, 20))

      assert_raises(ActiveRecord::RecordInvalid) do
        Bills::Occurrences.set!(bill: bill, month: JANUARY, amount_cents: 1_800_00, paid_on: Date.new(2027, 1, 20),
          account: account)
      end
      assert_equal 0, AccountEntry.count
    end
  end

  test "deleting a bill keeps the withdrawals its payments made" do
    in_wedding(@wedding) do
      account = create_account(balance_cents: 5_000_00)
      bill = create_bill(first_due_on: Date.new(2027, 1, 5))
      Bills::Occurrences.set!(bill: bill, month: JANUARY, amount_cents: 1_800_00, paid_on: Date.new(2027, 1, 5),
        account: account)

      bill.destroy!

      assert_equal 0, BillOccurrence.count
      assert_equal 3_200_00, cash_of(account)
    end
  end
end
