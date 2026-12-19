require "test_helper"

class ContractScheduleTest < ActiveSupport::TestCase
  setup do
    @wedding, = create_wedding
  end

  test "a generated schedule adds up to the total" do
    in_wedding(@wedding) do
      contract = create_contract(total_cents: 17_500_00, count: 27, first_due_on: Date.new(2027, 1, 10))

      assert_equal 27, contract.installments.size
      assert_equal 17_500_00, contract.installments.sum(&:amount_cents)
      assert_equal (1..27).to_a, contract.installments.map(&:number)
      assert_equal Date.new(2029, 3, 10), contract.installments.last.due_on
    end
  end

  test "an explicit schedule is numbered by due date" do
    in_wedding(@wedding) do
      contract = Contracts::Create.call(
        attributes: { vendor: create_vendor, category: create_category, description: "Foto", total_cents: 6_900_00 },
        schedule: { installments: [
          { amount_cents: 2_400_00, due_on: "2027-03-10" },
          { amount_cents: 2_100_00, due_on: "2027-01-10" },
          { amount_cents: 2_400_00, due_on: "2027-02-10" }
        ] }
      )

      assert_equal [ 2_100_00, 2_400_00, 2_400_00 ], contract.installments.map(&:amount_cents)
      assert_equal [ 1, 2, 3 ], contract.installments.map(&:number)
    end
  end

  # The form sends a down payment first, and it may fall on the same day as
  # the first installment: it has to stay installment 1.
  test "installments due on the same day keep the order they were sent in" do
    amounts = [ 5_000_00 ] + Array.new(29) { |index| 100_00 + index }
    schedule = { installments: amounts.map { |cents| { amount_cents: cents, due_on: "2027-01-10" } } }

    entries = Contracts::Schedule.entries_for(total_cents: amounts.sum, schedule: schedule)

    assert_equal amounts, entries.map(&:amount_cents)
    assert_equal (1..30).to_a, entries.map(&:number)
  end

  test "an explicit schedule that does not add up is refused and nothing is saved" do
    in_wedding(@wedding) do
      vendor = create_vendor
      category = create_category

      error = assert_raises(ApplicationError) do
        Contracts::Create.call(
          attributes: { vendor: vendor, category: category, description: "Foto", total_cents: 6_900_00 },
          schedule: { installments: [ { amount_cents: 6_899_99, due_on: "2027-01-10" } ] }
        )
      end
      assert_equal "installments_sum_mismatch", error.code
      assert_equal 0, Contract.count
    end
  end

  test "a total smaller than one cent per installment is refused" do
    in_wedding(@wedding) do
      error = assert_raises(ApplicationError) { create_contract(total_cents: 5, count: 6) }
      assert_equal "invalid_schedule", error.code
    end
  end

  test "a missing first due date is refused" do
    in_wedding(@wedding) do
      error = assert_raises(ApplicationError) do
        Contracts::Create.call(
          attributes: { vendor: create_vendor, category: create_category, description: "Foto", total_cents: 100 },
          schedule: { installment_count: 2 }
        )
      end
      assert_equal "invalid_schedule", error.code
    end
  end

  test "replacing the schedule rewrites every installment" do
    in_wedding(@wedding) do
      contract = create_contract(total_cents: 3_000_00, count: 3)
      Contracts::Schedule.replace!(contract, schedule: { installment_count: 2, first_due_on: "2027-05-05" })

      assert_equal [ 1_500_00, 1_500_00 ], contract.installments.map(&:amount_cents)
      assert_equal 2, Installment.where(contract_id: contract.id).count
    end
  end

  test "the schedule cannot be replaced once a payment is allocated" do
    in_wedding(@wedding) do
      contract = create_contract(total_cents: 3_000_00, count: 3)
      create_payment(account: create_account, amount_cents: 100_00, allocations: [ [ contract.installments.first, 100_00 ] ])

      error = assert_raises(ApplicationError) do
        Contracts::Schedule.replace!(contract, schedule: { installment_count: 2, first_due_on: "2027-05-05" })
      end
      assert_equal "contract_has_payments", error.code
      assert_equal 3, contract.installments.reload.size
    end
  end
end
