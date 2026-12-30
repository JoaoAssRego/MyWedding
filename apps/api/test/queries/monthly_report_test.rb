require "test_helper"

class MonthlyReportTest < ActiveSupport::TestCase
  TODAY = Date.new(2027, 1, 15)
  JANUARY = Date.new(2027, 1, 1)

  setup do
    travel_to Time.zone.local(2027, 1, 15, 12)
    @wedding, = create_wedding(wedding_date: Date.new(2027, 6, 20), other_income_cents: 10_000_00)
  end

  def report(month = JANUARY)
    Reports::Monthly.call(wedding: @wedding, month: month, today: TODAY)
  end

  test "the month adds the bills to the wedding installments that fall due in it" do
    in_wedding(@wedding) do
      rent = create_bill(description: "Aluguel", category: "housing", amount_cents: 1_800_00,
        first_due_on: Date.new(2027, 1, 5))
      create_bill(description: "Internet", category: "utilities", amount_cents: 100_00,
        first_due_on: Date.new(2027, 1, 20))
      create_bill(description: "IPVA", category: "transport", amount_cents: 900_00, recurrence: "once",
        first_due_on: Date.new(2027, 2, 10))
      contract = create_contract(total_cents: 3_000_00, count: 3, first_due_on: Date.new(2027, 1, 25))
      account = create_account(balance_cents: 9_000_00)
      Bills::Occurrences.set!(bill: rent, month: JANUARY, amount_cents: 1_800_00, paid_on: Date.new(2027, 1, 5))
      create_payment(account: account, amount_cents: 400_00, paid_on: Date.new(2027, 1, 12),
        allocations: [ [ contract.installments.first, 400_00 ] ])

      result = report

      assert_equal %w[Aluguel Internet], result[:bills].map { |item| item.bill.description }
      assert_equal %w[paid pending], result[:bills].map { |item| item.status(TODAY) }
      assert_equal [ 1 ], result[:installments].map(&:number)
      assert_equal(
        { bills_cents: 1_900_00, wedding_cents: 1_000_00, expected_cents: 2_900_00, paid_cents: 2_200_00,
          remaining_cents: 700_00, leftover_cents: 7_100_00 },
        result[:totals]
      )
      assert_equal(
        [ { category: "housing", expected_cents: 1_800_00, paid_cents: 1_800_00 },
          { category: "wedding", expected_cents: 1_000_00, paid_cents: 400_00 },
          { category: "utilities", expected_cents: 100_00, paid_cents: 0 } ],
        result[:categories]
      )
    end
  end

  test "a month's own amount replaces the bill's usual one, in that month only" do
    in_wedding(@wedding) do
      card = create_bill(description: "Fatura do cartão", category: "card", amount_cents: 1_800_00,
        first_due_on: Date.new(2027, 1, 20))
      Bills::Occurrences.set!(bill: card, month: Date.new(2027, 2, 1), amount_cents: 2_350_00)

      assert_equal 1_800_00, report[:totals][:bills_cents]
      assert_equal 2_350_00, report(Date.new(2027, 2, 1))[:totals][:bills_cents]
      assert_equal [ 1_800_00, 2_350_00, 1_800_00 ], report[:outlook].first(3).map { |month| month[:bills_cents] }
    end
  end

  test "an unpaid bill past its due date is overdue; one skipped this month is not" do
    in_wedding(@wedding) do
      create_bill(description: "Luz", amount_cents: 200_00, first_due_on: Date.new(2027, 1, 10))
      gym = create_bill(description: "Academia", amount_cents: 120_00, first_due_on: Date.new(2027, 1, 8))
      Bills::Occurrences.set!(bill: gym, month: JANUARY, amount_cents: 0)

      result = report

      assert_equal({ "Academia" => "skipped", "Luz" => "overdue" },
        result[:bills].to_h { |item| [ item.bill.description, item.status(TODAY) ] })
      assert_equal 200_00, result[:totals][:bills_cents]
    end
  end

  test "money counts on the day it leaves: a bill paid in another month moves to that month" do
    in_wedding(@wedding) do
      rent = create_bill(description: "Aluguel", amount_cents: 1_800_00, recurrence: "once",
        first_due_on: Date.new(2026, 12, 28))
      Bills::Occurrences.set!(bill: rent, month: Date.new(2026, 12, 1), amount_cents: 1_850_00,
        paid_on: Date.new(2027, 1, 3))

      assert_empty report(Date.new(2026, 12, 1))[:bills]
      assert_equal 0, report(Date.new(2026, 12, 1))[:totals][:expected_cents]

      item = report[:bills].sole
      assert_equal [ Date.new(2026, 12, 28), Date.new(2027, 1, 3), "paid" ],
        [ item.due_on, item.paid_on, item.status(TODAY) ]
      assert_equal 1_850_00, report[:totals][:paid_cents]
      assert_equal 1_850_00, report[:outlook].first[:bills_cents]
    end
  end

  test "an installment settled early leaves its due month; what is left of it stays there" do
    in_wedding(@wedding) do
      contract = create_contract(total_cents: 2_000_00, count: 2, first_due_on: Date.new(2027, 2, 10))
      first, second = contract.installments.order(:number).to_a
      create_payment(account: create_account, amount_cents: 1_300_00, paid_on: Date.new(2027, 1, 12),
        allocations: [ [ first, 1_000_00 ], [ second, 300_00 ] ])

      assert_equal [ 1_300_00, 1_300_00, 0 ],
        report[:totals].values_at(:wedding_cents, :paid_cents, :remaining_cents)
      assert_equal 1, report[:payments].size, "one payment is one entry, whatever it settles"
      assert_empty report(Date.new(2027, 2, 1))[:installments]
      assert_equal [ 700_00 ], report(Date.new(2027, 3, 1))[:installments].map(&:remaining_cents)
      assert_equal [ 1_300_00, 0, 700_00 ], report[:outlook].first(3).map { |month| month[:wedding_cents] }
    end
  end

  test "a payment with no installment counts too" do
    in_wedding(@wedding) do
      create_payment(account: create_account, amount_cents: 380_00, paid_on: Date.new(2027, 1, 31))

      assert_equal 380_00, report[:totals][:wedding_cents]
      assert_equal 380_00, report[:totals][:paid_cents]
      assert_equal [ { category: "wedding", expected_cents: 380_00, paid_cents: 380_00 } ], report[:categories]
      assert_empty report(Date.new(2027, 2, 1))[:payments]
    end
  end

  test "a pending bank line shows on its month without adding to it" do
    in_wedding(@wedding) do
      account = create_account
      import = StatementImport.create!(account: account, filename: "extrato.csv", file_format: "csv")
      lines = [ [ "2026-12-30", nil ], [ "2027-01-04", nil ], [ "2027-01-05", Time.current ] ]
        .each_with_index.map do |(posted_on, ignored_at), index|
          StatementLine.create!(statement_import: import, account: account, posted_on: posted_on,
            amount_cents: -100_00, fingerprint: index.to_s, ignored_at: ignored_at)
        end

      assert_equal [ lines.second ], report[:statement_lines]
      assert_equal 0, report[:totals][:expected_cents]
      assert_equal({ count: 2, first_on: Date.new(2026, 12, 30) }, report[:pending_lines])
    end
  end

  test "what is late is reported by due day, whatever month is being looked at" do
    in_wedding(@wedding) do
      rent = create_bill(description: "Aluguel", amount_cents: 1_800_00, first_due_on: Date.new(2026, 11, 5))
      create_bill(description: "Luz", amount_cents: 200_00, first_due_on: Date.new(2027, 1, 14))
      create_bill(description: "Internet", amount_cents: 100_00, first_due_on: TODAY)
      Bills::Occurrences.set!(bill: rent, month: Date.new(2026, 11, 1), amount_cents: 1_800_00,
        paid_on: Date.new(2026, 11, 5))
      Bills::Occurrences.set!(bill: rent, month: JANUARY, amount_cents: 0)
      contract = create_contract(total_cents: 2_000_00, count: 2, first_due_on: Date.new(2026, 12, 5))
      create_payment(account: create_account, amount_cents: 1_400_00, paid_on: Date.new(2026, 12, 4),
        allocations: [ [ contract.installments.first, 600_00 ], [ contract.installments.second, 800_00 ] ])

      assert_equal(
        [ { due_on: Date.new(2026, 12, 5), names: [ "Aluguel", "Gauss Fotografia" ], cents: 2_200_00 },
          { due_on: Date.new(2027, 1, 5), names: [ "Gauss Fotografia" ], cents: 200_00 },
          { due_on: Date.new(2027, 1, 14), names: [ "Luz" ], cents: 200_00 } ],
        report(Date.new(2027, 6, 1))[:overdue]
      )
    end
  end

  test "the dashboard's month is the monthly page's month" do
    in_wedding(@wedding) do
      create_bill(description: "Aluguel", amount_cents: 1_800_00, first_due_on: Date.new(2027, 1, 5))
      create_payment(account: create_account, amount_cents: 380_00, paid_on: Date.new(2027, 1, 12))

      dashboard = Reports::Dashboard.call(wedding: @wedding, today: TODAY)[:month]

      assert_equal report[:totals], dashboard.except(:month, :income_cents)
      assert_equal 2_180_00, dashboard[:expected_cents]
    end
  end

  test "the outlook covers twelve months from the current one, whatever month is being looked at" do
    in_wedding(@wedding) do
      create_bill(description: "Aluguel", amount_cents: 1_800_00, first_due_on: Date.new(2027, 1, 5))
      create_bill(description: "Financiamento", amount_cents: 500_00, first_due_on: Date.new(2027, 2, 5),
        ends_on: Date.new(2027, 4, 5))
      create_bill(description: "IPVA", amount_cents: 900_00, recurrence: "yearly", first_due_on: Date.new(2026, 3, 10))
      create_contract(total_cents: 3_000_00, count: 3, first_due_on: Date.new(2027, 2, 25))

      outlook = report(Date.new(2026, 10, 1))[:outlook]

      assert_equal Date.new(2027, 1, 1), outlook.first[:month]
      assert_equal Date.new(2027, 12, 1), outlook.last[:month]
      assert_equal [ 1_800_00, 2_300_00, 3_200_00, 2_300_00, 1_800_00 ], outlook.first(5).map { |m| m[:bills_cents] }
      assert_equal [ 0, 1_000_00, 1_000_00, 1_000_00, 0 ], outlook.first(5).map { |m| m[:wedding_cents] }
      assert_equal 3_300_00, outlook[1][:total_cents]
    end
  end

  test "a payment made before the rule changed still shows in its month" do
    in_wedding(@wedding) do
      bill = create_bill(description: "Curso", amount_cents: 300_00, first_due_on: Date.new(2026, 12, 10))
      Bills::Occurrences.set!(bill: bill, month: Date.new(2026, 12, 1), amount_cents: 300_00,
        paid_on: Date.new(2026, 12, 10))
      bill.update!(first_due_on: Date.new(2027, 1, 10))

      december = report(Date.new(2026, 12, 1))

      assert_equal [ "paid" ], december[:bills].map { |item| item.status(TODAY) }
      assert_equal Date.new(2026, 12, 10), december[:bills].first.due_on
    end
  end

  test "without an income there is no leftover to speak of" do
    @wedding.update!(other_income_cents: nil)

    in_wedding(@wedding) { assert_nil report[:totals][:leftover_cents] }
  end
end
