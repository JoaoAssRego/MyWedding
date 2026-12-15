module Investments
  # Writes the ledger of an investment. Three things can happen to one:
  #
  #   move!       a deposit or a withdrawal. With through_account, the money
  #               comes from (or goes back to) the cash of the investment's
  #               account, and the matching account entry is created here.
  #   set_value!  the couple read the current value at the bank; the
  #               difference from what the ledger says is recorded as yield.
  #   remove!     undoes one entry, together with its account entry.
  #
  # The balance may never go below zero, on the day of the entry or at the
  # end of the ledger. No CHECK can say that (it looks at other rows), so it
  # is checked here with the investment locked.
  module Ledger
    def self.move!(investment:, kind:, amount_cents:, occurred_on:, description: nil, through_account: true)
      unless InvestmentEntry::MOVEMENTS.include?(kind)
        raise ApplicationError.new(:invalid_kind, "O tipo precisa ser aporte ou resgate.",
          fields: { kind: [ "não está incluído na lista" ] })
      end

      ApplicationRecord.transaction(requires_new: true) do
        investment.lock!
        entry = investment.investment_entries.new(
          kind: kind, amount_cents: amount_cents, occurred_on: occurred_on, description: description.presence
        )
        entry.validate!
        entry.account_entry = cash_side(investment, entry) if through_account
        entry.save!
        ensure_not_negative!(investment, entry.occurred_on)
        entry
      end
    end

    # Returns the yield entry, or nil when the value is what the ledger
    # already says.
    def self.set_value!(investment:, value_cents:, observed_on:)
      value = Integer(value_cents, exception: false)
      unless value && value.between?(0, HasMoney::MAX_CENTS)
        raise ApplicationError.new(:invalid_value, "Informe o valor atual do investimento.",
          fields: { value_cents: [ "não é um valor válido" ] })
      end
      if observed_on.nil? || observed_on > Date.current
        raise ApplicationError.new(:invalid_date, "A data do valor não pode ser no futuro.",
          fields: { observed_on: [ "não pode ser no futuro" ] })
      end

      ApplicationRecord.transaction(requires_new: true) do
        investment.lock!
        difference = value - balance(investment, on: observed_on)
        next nil if difference.zero?

        entry = investment.investment_entries.create!(
          kind: "yield", amount_cents: difference, occurred_on: observed_on, description: "Valor conferido"
        )
        ensure_not_negative!(investment, observed_on)
        entry
      end
    end

    def self.remove!(entry)
      ApplicationRecord.transaction(requires_new: true) do
        investment = entry.investment
        investment.lock!
        account_entry = entry.account_entry
        entry.destroy!
        account_entry&.destroy!
        ensure_not_negative!(investment, entry.occurred_on)
      end
    end

    def self.balance(investment, on: nil)
      entries = investment.investment_entries
      entries = entries.where(occurred_on: ..on) if on
      entries.sum(InvestmentEntry::SIGNED_SQL).to_i
    end

    # Money going into the investment leaves the account's cash, and the
    # other way around.
    def self.cash_side(investment, entry)
      deposit = entry.kind == "deposit"
      investment.account.account_entries.create!(
        kind: deposit ? "withdrawal" : "deposit",
        amount_cents: entry.amount_cents,
        occurred_on: entry.occurred_on,
        description: "#{deposit ? 'Aplicação em' : 'Resgate de'} #{investment.name}".truncate(200)
      )
    end
    private_class_method :cash_side

    def self.ensure_not_negative!(investment, date)
      lowest = [ balance(investment, on: date), balance(investment) ].min
      return unless lowest.negative?

      raise ApplicationError.new(:insufficient_balance,
        "O investimento ficaria negativo em #{Money.from_cents(-lowest)}. Confiram o valor e a data.",
        fields: { amount_cents: [ "maior que o saldo do investimento" ] })
    end
    private_class_method :ensure_not_negative!
  end
end
