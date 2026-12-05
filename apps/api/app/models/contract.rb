class Contract < ApplicationRecord
  validates :vendor, presence: true
  validates :total_cents, numericality: {
    only_integer: true, greater_than_or_equal_to: 0
  }
  validates :installment_count, numericality: {
    only_integer: true, greater_than_or_equal_to: 1
  }
  validate :total_cents_covers_installment_count

  def total
    Money.from_cents(total_cents)
  end

  def installments
    total.split(installment_count).map.with_index(1) do |amount, number|
      Installment.new(number: number, amount: amount)
    end
  end

  private

  def total_cents_covers_installment_count
    return if total_cents.nil? || installment_count.nil?

    errors.add(:total_cents, "must cover installment count") if total_cents < installment_count
  end
end
