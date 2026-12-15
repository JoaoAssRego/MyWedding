module Bills
  # Says what happened to a bill in one month.
  #
  #   set!    the month's amount and, when paid, the day it was paid. Naming
  #           an account makes the payment a withdrawal on it, so the
  #           account's balance and the bank statement see it too.
  #   reset!  back to the rule: expected, unpaid, the bill's usual amount.
  #
  # A row is kept only for a month that differs from the rule (see
  # BillOccurrence), so setting a month back to "unpaid, usual amount" deletes
  # its row.
  module Occurrences
    def self.set!(bill:, month:, amount_cents:, paid_on: nil, account: nil)
      month = month.beginning_of_month
      ApplicationRecord.transaction(requires_new: true) do
        bill.lock!
        occurrence = bill.bill_occurrences.find_or_initialize_by(month: month)
        ensure_due!(bill, month) if occurrence.new_record?

        previous_entry = occurrence.account_entry
        occurrence.assign_attributes(amount_cents: amount_cents, paid_on: paid_on, account_entry: nil)
        occurrence.validate!
        occurrence.account_entry = withdrawal(bill, occurrence, account) if pays_from_account?(occurrence, account)

        if occurrence.paid_on.nil? && occurrence.amount_cents == bill.amount_cents
          occurrence.destroy! if occurrence.persisted?
          occurrence = nil
        else
          occurrence.save!
        end
        previous_entry&.destroy!
        occurrence
      end
    end

    def self.reset!(bill:, month:)
      ApplicationRecord.transaction(requires_new: true) do
        occurrence = bill.bill_occurrences.find_by(month: month.beginning_of_month)
        next unless occurrence

        entry = occurrence.account_entry
        occurrence.destroy!
        entry&.destroy!
      end
    end

    def self.ensure_due!(bill, month)
      return if bill.due_on_in(month)

      raise ApplicationError.new(:not_due, "Esta despesa não vence em #{I18n.l(month, format: '%m/%Y')}.")
    end
    private_class_method :ensure_due!

    def self.pays_from_account?(occurrence, account)
      account && occurrence.paid_on && occurrence.amount_cents.positive?
    end
    private_class_method :pays_from_account?

    def self.withdrawal(bill, occurrence, account)
      account.account_entries.create!(
        kind: "withdrawal", amount_cents: occurrence.amount_cents, occurred_on: occurrence.paid_on,
        description: bill.description.truncate(200)
      )
    end
    private_class_method :withdrawal
  end
end
