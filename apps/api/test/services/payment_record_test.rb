require "test_helper"

class PaymentRecordTest < ActiveSupport::TestCase
  setup do
    @wedding, = create_wedding
  end

  test "one payment settles three installments" do
    in_wedding(@wedding) do
      installments = create_contract(total_cents: 9_000_00, count: 3).installments
      payment = create_payment(
        account: create_account, amount_cents: 9_000_00,
        allocations: installments.map { |installment| [ installment, 3_000_00 ] }
      )

      assert_equal 3, payment.payment_allocations.size
      assert_equal 0, payment.unallocated_cents
      assert_equal %w[paid paid paid], Installment.with_paid.order(:number).map(&:status)
    end
  end

  test "one installment is settled by two partial payments" do
    in_wedding(@wedding) do
      installment = create_contract(total_cents: 1_000_00, count: 1).installments.first
      account = create_account
      create_payment(account: account, amount_cents: 400_00, allocations: [ [ installment, 400_00 ] ])
      assert_equal "partial", Installment.with_paid.find(installment.id).status

      create_payment(account: account, amount_cents: 600_00, allocations: [ [ installment, 600_00 ] ])
      assert_equal "paid", Installment.with_paid.find(installment.id).status
    end
  end

  test "allocating more than the payment is refused with a readable message" do
    in_wedding(@wedding) do
      installment = create_contract(total_cents: 1_000_00, count: 1).installments.first

      error = assert_raises(ApplicationError) do
        create_payment(account: create_account, amount_cents: 500_00, allocations: [ [ installment, 500_01 ] ])
      end
      assert_equal "allocations_exceed_payment", error.code
      assert_match "R$ 500,01", error.message
      assert_equal 0, Payment.count
    end
  end

  test "allocating more than the installment still owes is refused" do
    in_wedding(@wedding) do
      installment = create_contract(total_cents: 1_000_00, count: 1).installments.first
      account = create_account
      create_payment(account: account, amount_cents: 700_00, allocations: [ [ installment, 700_00 ] ])

      error = assert_raises(ApplicationError) do
        create_payment(account: account, amount_cents: 500_00, allocations: [ [ installment, 300_01 ] ])
      end
      assert_equal "allocation_exceeds_installment", error.code
      assert_match "R$ 300,00", error.message
    end
  end

  test "the same installment twice in one payment is refused" do
    in_wedding(@wedding) do
      installment = create_contract(total_cents: 1_000_00, count: 1).installments.first

      error = assert_raises(ApplicationError) do
        create_payment(account: create_account, amount_cents: 500_00,
          allocations: [ [ installment, 100_00 ], [ installment, 100_00 ] ])
      end
      assert_equal "invalid_allocation", error.code
    end
  end

  test "updating a payment replaces its allocations" do
    in_wedding(@wedding) do
      first, second = create_contract(total_cents: 2_000_00, count: 2).installments
      payment = create_payment(account: create_account, amount_cents: 1_000_00, allocations: [ [ first, 1_000_00 ] ])

      Payments::Record.update!(payment, attributes: { amount_cents: 800_00 },
        allocations: [ { installment_id: second.id, amount_cents: 800_00 } ])

      assert_equal [ second.id ], payment.payment_allocations.map(&:installment_id)
      assert_equal 0, Installment.with_paid.find(first.id).paid_cents
      assert_equal 800_00, Installment.with_paid.find(second.id).paid_cents
    end
  end

  test "shrinking a payment below its allocations, without new allocations, is refused" do
    in_wedding(@wedding) do
      installment = create_contract(total_cents: 1_000_00, count: 1).installments.first
      payment = create_payment(account: create_account, amount_cents: 1_000_00, allocations: [ [ installment, 1_000_00 ] ])

      error = assert_raises(ApplicationError) do
        Payments::Record.update!(payment, attributes: { amount_cents: 900_00 }, allocations: nil)
      end
      assert_equal "allocations_exceed_payment", error.code
    end
  end

  test "deleting a payment reopens its installments" do
    in_wedding(@wedding) do
      installment = create_contract(total_cents: 1_000_00, count: 1).installments.first
      payment = create_payment(account: create_account, amount_cents: 1_000_00, allocations: [ [ installment, 1_000_00 ] ])
      payment.destroy!

      assert_equal 0, Installment.with_paid.find(installment.id).paid_cents
    end
  end
end
