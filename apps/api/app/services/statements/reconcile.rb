module Statements
  # Links statement lines (what the bank says happened) to payments and
  # account entries (what the couple recorded).
  module Reconcile
    # Days of tolerance between the bank's date and the recorded one: a boleto
    # paid on Friday night may only show on Monday.
    WINDOW = 3

    def self.suggestions_for(line)
      range = (line.posted_on - WINDOW)..(line.posted_on + WINDOW)
      distance = ->(date) { (date - line.posted_on).abs }

      if line.debit?
        payments = Payment.where(account_id: line.account_id, amount_cents: line.amount_cents.abs, paid_on: range)
          .where.missing(:statement_line).sort_by { |payment| distance.call(payment.paid_on) }
        entries = unmatched_entries(line, "withdrawal", range).sort_by { |entry| distance.call(entry.occurred_on) }
        { payments: payments, account_entries: entries }
      else
        entries = unmatched_entries(line, "deposit", range).sort_by { |entry| distance.call(entry.occurred_on) }
        { payments: [], account_entries: entries }
      end
    end

    def self.match!(line, payment: nil, account_entry: nil)
      ensure_pending!(line)
      target = payment || account_entry
      raise ApplicationError.new(:invalid_match, "Informe um pagamento ou um lançamento da conta.") if target.nil?

      expected = payment ? line.amount_cents.abs : line.amount_cents
      actual = payment ? payment.amount_cents : account_entry.signed_cents
      if target.account_id != line.account_id || actual != expected || (payment && !line.debit?)
        raise ApplicationError.new(:invalid_match, "O valor ou a conta não batem com a linha do extrato.")
      end
      if StatementLine.where.not(id: line.id).exists?(payment ? { payment_id: target.id } : { account_entry_id: target.id })
        raise ApplicationError.new(:already_matched, "Este registro já está conciliado com outra linha.", status: :conflict)
      end

      line.update!(payment: payment, account_entry: account_entry, ignored_at: nil)
      line
    end

    def self.unmatch!(line)
      line.update!(payment: nil, account_entry: nil, ignored_at: nil)
      line
    end

    def self.ignore!(line)
      ensure_pending!(line)
      line.update!(ignored_at: Time.current)
      line
    end

    # Matches every pending line that has exactly one candidate. With two
    # candidates the choice is a person's, not the program's.
    def self.auto_match!(lines)
      lines.count do |line|
        next false unless line.state == "pending"

        suggestions = suggestions_for(line)
        candidates = suggestions[:payments] + suggestions[:account_entries]
        next false unless candidates.size == 1

        candidate = candidates.first
        match!(line, payment: candidate.is_a?(Payment) ? candidate : nil,
          account_entry: candidate.is_a?(AccountEntry) ? candidate : nil)
        true
      end
    end

    # Turns a line nobody recorded into an account entry: a deposit for money
    # that came in, a withdrawal for money that left.
    def self.create_entry_from!(line, description: nil)
      ensure_pending!(line)
      ApplicationRecord.transaction(requires_new: true) do
        entry = AccountEntry.create!(
          account_id: line.account_id, kind: line.debit? ? "withdrawal" : "deposit",
          amount_cents: line.amount_cents.abs, occurred_on: line.posted_on,
          description: (description.presence || line.description)&.truncate(200)
        )
        match!(line, account_entry: entry)
        entry
      end
    end

    # The line is a bill of the house being paid (rent, a card invoice): marks
    # that month of the bill as paid with the bank's date, amount and account,
    # and ties the line to the withdrawal it makes. A bill not saved yet is
    # registered along the way, starting in the month it first falls due.
    def self.pay_bill!(line, bill:, month: nil)
      ensure_pending!(line)
      raise ApplicationError.new(:invalid_match, "Só uma saída do extrato pode pagar uma despesa.") unless line.debit?

      ApplicationRecord.transaction(requires_new: true) do
        bill.save! if bill.new_record?
        bill.lock!
        month ||= bill.first_due_on.beginning_of_month
        # Marked as paid with no account is the same money, now seen by the
        # bank. Paid from an account already has a withdrawal of its own.
        if bill.bill_occurrences.find_by(month: month)&.account_entry_id
          raise ApplicationError.new(:bill_already_paid,
            "Esta despesa já foi paga por uma conta neste mês. Conciliem a linha com essa retirada, ou desfaçam o pagamento antes.",
            status: :conflict)
        end

        occurrence = Bills::Occurrences.set!(bill: bill, month: month, amount_cents: line.amount_cents.abs,
          paid_on: line.posted_on, account: line.account)
        match!(line, account_entry: occurrence.account_entry)
      end
    end

    def self.unmatched_entries(line, kind, range)
      AccountEntry.where(account_id: line.account_id, kind: kind, amount_cents: line.amount_cents.abs, occurred_on: range)
        .where.missing(:statement_line).to_a
    end
    private_class_method :unmatched_entries

    def self.ensure_pending!(line)
      return if line.state == "pending"

      raise ApplicationError.new(:line_already_resolved, "Esta linha já foi conciliada ou ignorada.", status: :conflict)
    end
    private_class_method :ensure_pending!
  end
end
