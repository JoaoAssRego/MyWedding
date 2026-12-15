module Contracts
  # The only code that writes installments. It turns what the client asked for
  # into rows and guarantees the invariant no CHECK can express: the amounts
  # of a contract's installments add up to exactly its total.
  #
  # Two ways to describe a schedule:
  #
  #   { installment_count: 10, first_due_on: "2027-01-10", interval_months: 1 }
  #     -> the total is split evenly (Money#split) and the dates generated;
  #
  #   { installments: [ { amount_cents: 500_00, due_on: "2027-01-10" }, ... ] }
  #     -> explicit amounts and dates, e.g. a down payment plus equal parts.
  module Schedule
    Entry = Data.define(:number, :amount_cents, :due_on)

    def self.entries_for(total_cents:, schedule:)
      schedule = (schedule || {}).to_h.symbolize_keys
      entries = schedule[:installments].present? ? explicit(schedule[:installments]) : generated(total_cents, schedule)

      sum = entries.sum(&:amount_cents)
      unless sum == total_cents
        raise ApplicationError.new(:installments_sum_mismatch,
          "A soma das parcelas (#{Money.from_cents(sum)}) precisa ser igual ao total do contrato " \
          "(#{Money.from_cents(total_cents)}).", fields: { installments: [ "soma diferente do total" ] })
      end

      entries
    end

    # Replaces every installment of the contract. Refused while any of them
    # has a payment allocated: the allocations would lose what they point to.
    def self.replace!(contract, schedule:)
      if PaymentAllocation.joins(:installment).exists?(installments: { contract_id: contract.id })
        raise ApplicationError.new(:contract_has_payments,
          "Este contrato já tem pagamentos. Remova as alocações antes de refazer as parcelas.", status: :conflict)
      end

      entries = entries_for(total_cents: contract.total_cents, schedule: schedule)
      ApplicationRecord.transaction(requires_new: true) do
        contract.installments.destroy_all
        create_all!(contract, entries)
      end
    end

    def self.create_all!(contract, entries)
      entries.each do |entry|
        contract.installments.create!(number: entry.number, amount_cents: entry.amount_cents, due_on: entry.due_on)
      end
      contract.installments.reload
    end

    def self.generated(total_cents, schedule)
      count = Integer(schedule[:installment_count] || 1, exception: false)
      first_due_on = parse_date(schedule[:first_due_on])
      interval = Integer(schedule[:interval_months] || 1, exception: false)
      unless count&.between?(1, InstallmentPlan::MAX_COUNT)
        raise ArgumentError, "a quantidade de parcelas precisa estar entre 1 e #{InstallmentPlan::MAX_COUNT}"
      end
      raise ArgumentError, "o intervalo precisa estar entre 1 e 12 meses" unless interval&.between?(1, 12)
      raise ArgumentError, "o total precisa ter pelo menos um centavo por parcela" if total_cents < count

      InstallmentPlan.build(
        total: Money.from_cents(total_cents), count: count, first_due_on: first_due_on, interval_months: interval
      ).map { |entry| Entry.new(number: entry.number, amount_cents: entry.amount.cents, due_on: entry.due_on) }
    rescue ArgumentError => error
      raise ApplicationError.new(:invalid_schedule, "Parcelamento inválido: #{error.message}",
        fields: { installments: [ error.message ] })
    end
    private_class_method :generated

    def self.explicit(installments)
      if installments.size > InstallmentPlan::MAX_COUNT
        raise ApplicationError.new(:invalid_schedule, "São permitidas no máximo #{InstallmentPlan::MAX_COUNT} parcelas.")
      end

      pairs = installments.map { |item| item.to_h.symbolize_keys }.map do |item|
        amount = Integer(item[:amount_cents], exception: false)
        unless amount&.positive?
          raise ApplicationError.new(:invalid_schedule, "Cada parcela precisa de um valor inteiro maior que zero.")
        end

        [ amount, parse_date(item[:due_on]) ]
      end
      # sort_by does not promise to keep the order of equal dates, so the
      # position breaks the tie: a down payment sent first and due on the same
      # day as the first installment stays installment 1.
      by_date = pairs.each_with_index.sort_by { |(_amount, due_on), position| [ due_on, position ] }.map(&:first)
      by_date.map.with_index(1) do |(amount, due_on), number|
        Entry.new(number: number, amount_cents: amount, due_on: due_on)
      end
    end
    private_class_method :explicit

    def self.parse_date(value)
      Date.iso8601(value.to_s)
    rescue Date::Error
      raise ApplicationError.new(:invalid_schedule, "Informe o vencimento no formato AAAA-MM-DD.",
        fields: { first_due_on: [ "data inválida" ] })
    end
    private_class_method :parse_date
  end
end
