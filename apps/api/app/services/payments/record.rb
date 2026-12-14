module Payments
  # Creates or updates a payment together with its allocations.
  #
  #   allocations: [ { installment_id: 12, amount_cents: 300_00 }, ... ]
  #
  # One payment can settle several installments, and one installment can be
  # settled by several payments. The two limits — never allocate more than the
  # payment, never allocate more than what the installment still owes — are
  # checked here with the rows locked, and again by a trigger in the database.
  module Record
    # Both entry points are all-or-nothing on their own: a refused allocation
    # takes the payment row back with it.
    def self.create!(attributes:, allocations:)
      ApplicationRecord.transaction(requires_new: true) do
        payment = Payment.new(attributes)
        payment.save!
        replace_allocations!(payment, allocations)
        payment
      end
    end

    def self.update!(payment, attributes:, allocations:)
      ApplicationRecord.transaction(requires_new: true) { apply_update!(payment, attributes, allocations) }
    end

    def self.apply_update!(payment, attributes, allocations)
      payment.lock!
      payment.assign_attributes(attributes)
      if allocations.nil? && payment.amount_cents.to_i < payment.payment_allocations.sum(:amount_cents)
        raise ApplicationError.new(:allocations_exceed_payment,
          "O novo valor é menor que o total já alocado em parcelas. Ajuste as alocações junto.",
          fields: { amount_cents: [ "menor que o total alocado" ] })
      end
      # When the amount shrinks, the old allocations may no longer fit; they
      # are rewritten below, so clear them before the trigger sees the update.
      payment.payment_allocations.destroy_all unless allocations.nil?
      payment.save!
      replace_allocations!(payment, allocations) unless allocations.nil?
      payment
    end
    private_class_method :apply_update!

    def self.replace_allocations!(payment, allocations)
      wanted = normalize(allocations)
      total = wanted.sum { |item| item[:amount_cents] }
      if total > payment.amount_cents
        raise ApplicationError.new(:allocations_exceed_payment,
          "As alocações (#{Money.from_cents(total)}) passam do valor do pagamento (#{payment.amount}).",
          fields: { allocations: [ "passam do valor do pagamento" ] })
      end

      payment.payment_allocations.destroy_all
      # Lock in id order so two payments touching the same installments never
      # wait on each other in a cycle.
      installments = Installment.where(id: wanted.map { |item| item[:installment_id] }).order(:id).lock.index_by(&:id)

      wanted.each do |item|
        installment = installments[item[:installment_id]] or raise ApplicationError.new(
          :installment_not_found, "Parcela #{item[:installment_id]} não encontrada.", status: :not_found
        )
        allocate!(payment, installment, item[:amount_cents])
      end
      payment.payment_allocations.reset
    end
    private_class_method :replace_allocations!

    def self.allocate!(payment, installment, amount_cents)
      remaining = installment.amount_cents - installment.payment_allocations.sum(:amount_cents)
      if amount_cents > remaining
        raise ApplicationError.new(:allocation_exceeds_installment,
          "A parcela #{installment.number} só tem #{Money.from_cents([ remaining, 0 ].max)} em aberto.",
          fields: { allocations: [ "valor maior que o saldo da parcela #{installment.number}" ] })
      end

      payment.payment_allocations.create!(installment: installment, amount_cents: amount_cents)
    end
    private_class_method :allocate!

    def self.normalize(allocations)
      items = Array(allocations).map { |item| item.to_h.symbolize_keys }.map do |item|
        installment_id = Integer(item[:installment_id], exception: false)
        amount_cents = Integer(item[:amount_cents], exception: false)
        unless installment_id && amount_cents&.positive?
          raise ApplicationError.new(:invalid_allocation,
            "Cada alocação precisa de uma parcela e de um valor inteiro maior que zero.")
        end

        { installment_id: installment_id, amount_cents: amount_cents }
      end
      if items.map { |item| item[:installment_id] }.uniq.size != items.size
        raise ApplicationError.new(:invalid_allocation, "A mesma parcela aparece mais de uma vez nas alocações.")
      end

      items
    end
    private_class_method :normalize
  end
end
