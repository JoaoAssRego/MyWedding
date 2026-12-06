require "test_helper"

class ContractTest < ActiveSupport::TestCase
  setup do
    @contract_photographer = contracts(:photographer)
  end

  test "fixture is valid" do
    assert @contract_photographer.valid?, @contract_photographer.errors.full_messages.inspect
  end

  test "requires a vendor" do
    @contract_photographer.vendor = ""

    assert_not @contract_photographer.valid?
    assert_includes @contract_photographer.errors[:vendor], "can't be blank"
  end

  test "rejects a negative total" do
    @contract_photographer.total_cents = -1

    assert_not @contract_photographer.valid?
    assert_includes @contract_photographer.errors[:total_cents], "must be greater than or equal to 0"
  end

  test "rejects a fractional total" do
    @contract_photographer.total_cents = 49.9

    assert_not @contract_photographer.valid?
    assert_includes @contract_photographer.errors[:total_cents], "must be an integer"
  end

  test "rejects a non-numeric total" do
    @contract_photographer.total_cents = "abc"

    assert_not @contract_photographer.valid?
    assert_includes @contract_photographer.errors[:total_cents], "is not a number"
  end

  test "rejects zero installments" do
    @contract_photographer.installment_count = 0

    assert_not @contract_photographer.valid?
    assert_includes @contract_photographer.errors[:installment_count], "must be greater than or equal to 1"
  end

  test "rejects a fractional installment count" do
    @contract_photographer.installment_count = 1.5

    assert_not @contract_photographer.valid?
    assert_includes @contract_photographer.errors[:installment_count], "must be an integer"
  end

  test "rejects a total smaller than the installment count" do
    @contract_photographer.total_cents = 19

    assert_not @contract_photographer.valid?
    assert_includes @contract_photographer.errors[:total_cents], "must cover installment count"
  end

  test "rejects a nil total without raising" do
    @contract_photographer.total_cents = nil

    assert_not @contract_photographer.valid?
    assert_includes @contract_photographer.errors[:total_cents], "is not a number"
  end

  test "accepts a total equal to the installment count" do
    @contract_photographer.total_cents = @contract_photographer.installment_count

    assert @contract_photographer.valid?, @contract_photographer.errors.full_messages.inspect
  end

  test "total is money" do
    assert_instance_of Money, @contract_photographer.total
  end

  test "sum of installment is equal to total" do
    sum = @contract_photographer.installments.sum(Money.from_cents(0), &:amount)

    assert_equal @contract_photographer.total, sum
  end

  test "rejects 5 cents split into 10 installments" do
    assert_raises ActiveRecord::RecordInvalid do
      Contract.create!(
        vendor: "Gauss",
        total_cents: 5,
        installment_count: 10
      )
    end
  end
end
