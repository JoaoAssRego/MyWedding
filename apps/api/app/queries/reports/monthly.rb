module Reports
  # One month of the couple's money, wedding and everything else, told by the
  # day the money moves: what already left sits on the day it was paid, what is
  # still open on the day it falls due. A bill due in December and paid in
  # January is January's money (docs/adr/0014).
  #
  # The bills of the month come from rules (Bill), so their occurrences are
  # computed here and overridden by the months that have a row of their own
  # (BillOccurrence). The wedding's share is the payments made in the month
  # plus what is still owed on the installments that fall due in it. A payment
  # and the installment it settles are never both counted: the installment
  # only counts for what is left of it.
  module Monthly
    OUTLOOK_MONTHS = 12
    LOOKBACK_MONTHS = 12
    WEDDING = "wedding".freeze

    # One bill in one month.
    Item = Data.define(:bill, :month, :due_on, :amount_cents, :paid_on, :account_entry) do
      def paid? = !paid_on.nil?

      def status(today)
        return "paid" if paid?
        return "skipped" if amount_cents.zero?

        due_on < today ? "overdue" : "pending"
      end
    end

    def self.call(wedding:, month:, today: Date.current)
      Report.new(wedding: wedding, month: month.beginning_of_month, today: today).to_h
    end

    class Report
      def initialize(wedding:, month:, today:)
        @wedding = wedding
        @month = month
        @today = today
        @this_month = today.beginning_of_month
        @bills = Bill.order(:id).to_a
        first = [ @month, @this_month << LOOKBACK_MONTHS ].min
        last = [ @month, @this_month >> (OUTLOOK_MONTHS - 1) ].max.end_of_month
        occurrences = BillOccurrence.where(month: first..last).or(BillOccurrence.where(paid_on: first..last))
          .includes(:bill, account_entry: :account).to_a
        @occurrences = occurrences.index_by { |occurrence| [ occurrence.bill_id, occurrence.month ] }
        @paid = occurrences.select(&:paid?).group_by { |occurrence| occurrence.paid_on.beginning_of_month }
      end

      def to_h
        items = items_in(@month)
        installments = Installment.with_paid.open.where(installments: { due_on: days_of(@month) })
          .includes(contract: :vendor).order(:due_on, :id).to_a
        payments = Payment.with_details.where(paid_on: days_of(@month)).order(:paid_on, :id).to_a
        {
          month: @month, today: @today, income_cents: @wedding.monthly_income_cents,
          bills: items, installments: installments, payments: payments,
          statement_lines: StatementLine.unresolved.where(posted_on: days_of(@month)).order(:posted_on, :id).to_a,
          totals: totals(items, installments, payments),
          categories: categories(items, installments, payments),
          overdue: overdue,
          pending_lines: pending_lines,
          outlook: outlook
        }
      end

      private

      def days_of(month) = month..month.end_of_month

      # The bills whose money belongs to the month: the ones paid in it,
      # whenever they were due, and the ones due in it that nobody paid yet.
      def items_in(month)
        (paid_in(month) + unpaid_in(month)).sort_by { |item| [ item.paid_on || item.due_on, item.bill.id ] }
      end

      def paid_in(month)
        @paid.fetch(month, []).map { |occurrence| item(occurrence.bill, occurrence.month, occurrence) }
      end

      # A bill shows in a month when its rule reaches the month, or when the
      # month has a row of its own (adjusted before the rule was changed).
      def unpaid_in(month)
        @bills.filter_map do |bill|
          occurrence = @occurrences[[ bill.id, month ]]
          next if occurrence&.paid?

          item(bill, month, occurrence) if occurrence || bill.due_on_in(month)
        end
      end

      def item(bill, month, occurrence)
        Item.new(
          bill: bill, month: month,
          due_on: bill.due_on_in(month) || BillSchedule.day_in(first_due_on: bill.first_due_on, month: month),
          amount_cents: occurrence ? occurrence.amount_cents : bill.amount_cents,
          paid_on: occurrence&.paid_on, account_entry: occurrence&.account_entry
        )
      end

      def totals(items, installments, payments)
        bills = items.sum(&:amount_cents)
        wedding = installments.sum(&:remaining_cents) + payments.sum(&:amount_cents)
        paid = items.select(&:paid?).sum(&:amount_cents) + payments.sum(&:amount_cents)
        expected = bills + wedding
        income = @wedding.monthly_income_cents
        {
          bills_cents: bills, wedding_cents: wedding, expected_cents: expected, paid_cents: paid,
          remaining_cents: expected - paid, leftover_cents: income && (income - expected)
        }
      end

      # Where the month goes, largest first. The wedding is one line of it.
      def categories(items, installments, payments)
        rows = items.group_by { |item| item.bill.category }.map do |category, group|
          { category: category, expected_cents: group.sum(&:amount_cents),
            paid_cents: group.select(&:paid?).sum(&:amount_cents) }
        end
        paid = payments.sum(&:amount_cents)
        rows << { category: WEDDING, expected_cents: paid + installments.sum(&:remaining_cents), paid_cents: paid }
        rows.reject { |row| row[:expected_cents].zero? }.sort_by { |row| [ -row[:expected_cents], row[:category] ] }
      end

      # What is past its due date and still open, day by day, so the page can
      # point at the day: a bill nobody marked as paid, an installment not
      # fully settled.
      def overdue
        bills = (0..LOOKBACK_MONTHS).flat_map { |back| unpaid_in(@this_month << back) }
          .select { |item| item.status(@today) == "overdue" }
          .map { |item| [ item.due_on, item.bill.description, item.amount_cents ] }
        late = Installment.with_paid.open.where(installments: { due_on: ...@today })
          .includes(contract: :vendor).order(:due_on, :id)
          .map { |installment| [ installment.due_on, installment.contract.vendor.name, installment.remaining_cents ] }

        (bills + late).group_by(&:first).sort.map do |due_on, rows|
          { due_on: due_on, names: rows.map(&:second), cents: rows.sum(&:third) }
        end
      end

      # Bank lines waiting for a decision, whatever their month. They are not
      # money of the month until they become a payment or meet one.
      def pending_lines
        count, first_on = StatementLine.unresolved.pick(Arel.sql("COUNT(*)"), Arel.sql("MIN(posted_on)"))
        { count: count, first_on: first_on }
      end

      # The spending of the next twelve months, from the current one, by the
      # same rule as the month on screen.
      def outlook
        months = Array.new(OUTLOOK_MONTHS) { |index| @this_month >> index }
        range = months.first..months.last.end_of_month
        wedding = Hash.new(0)
        Payment.where(paid_on: range).pluck(:paid_on, :amount_cents)
          .each { |paid_on, cents| wedding[paid_on.beginning_of_month] += cents }
        Installment.with_paid.open.where(installments: { due_on: range })
          .each { |installment| wedding[installment.due_on.beginning_of_month] += installment.remaining_cents }
        months.map do |month|
          bills = items_in(month).sum(&:amount_cents)
          { month: month, bills_cents: bills, wedding_cents: wedding[month], total_cents: bills + wedding[month] }
        end
      end
    end
    private_constant :Report
  end
end
