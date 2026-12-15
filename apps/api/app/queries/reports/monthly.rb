module Reports
  # One month of the couple's money, wedding and everything else: what is
  # expected to leave, what already left, and what is left of the income.
  #
  # Two sources feed it. The bills of the month come from rules (Bill), so
  # their occurrences are computed here, month by month, and overridden by
  # the months that have a row of their own (BillOccurrence). The wedding's
  # share is the installments that fall due in the month.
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

      def open?(today) = %w[pending overdue].include?(status(today))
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
        last = [ @month, @this_month >> (OUTLOOK_MONTHS - 1) ].max
        @occurrences = BillOccurrence.where(month: first..last).includes(account_entry: :account)
          .index_by { |occurrence| [ occurrence.bill_id, occurrence.month ] }
      end

      def to_h
        items = items_in(@month)
        installments = installments_in(@month)
        {
          month: @month, today: @today, income_cents: @wedding.monthly_income_cents,
          bills: items, installments: installments,
          totals: totals(items, installments),
          categories: categories(items, installments),
          overdue: overdue,
          outlook: outlook
        }
      end

      private

      # A bill shows in a month when its rule reaches the month, or when the
      # month has a row of its own (paid before the rule was changed).
      def items_in(month)
        items = @bills.filter_map do |bill|
          occurrence = @occurrences[[ bill.id, month ]]
          due_on = bill.due_on_in(month)
          next unless due_on || occurrence

          Item.new(
            bill: bill, month: month,
            due_on: due_on || BillSchedule.day_in(first_due_on: bill.first_due_on, month: month),
            amount_cents: occurrence ? occurrence.amount_cents : bill.amount_cents,
            paid_on: occurrence&.paid_on, account_entry: occurrence&.account_entry
          )
        end
        items.sort_by { |item| [ item.due_on, item.bill.id ] }
      end

      def installments_in(month)
        Installment.with_paid
          .where(installments: { due_on: month..month.end_of_month })
          .includes(contract: :vendor)
          .order(:due_on, :id)
          .to_a
      end

      def totals(items, installments)
        bills = items.sum(&:amount_cents)
        wedding = installments.sum(&:amount_cents)
        paid = items.select(&:paid?).sum(&:amount_cents) + installments.sum(&:paid_cents)
        expected = bills + wedding
        income = @wedding.monthly_income_cents
        {
          bills_cents: bills, wedding_cents: wedding, expected_cents: expected, paid_cents: paid,
          remaining_cents: expected - paid, leftover_cents: income && (income - expected)
        }
      end

      # Where the month goes, largest first. The wedding is one line of it.
      def categories(items, installments)
        rows = items.group_by { |item| item.bill.category }.map do |category, group|
          { category: category, expected_cents: group.sum(&:amount_cents),
            paid_cents: group.select(&:paid?).sum(&:amount_cents) }
        end
        if installments.any?
          rows << { category: WEDDING, expected_cents: installments.sum(&:amount_cents),
                    paid_cents: installments.sum(&:paid_cents) }
        end
        rows.reject { |row| row[:expected_cents].zero? }.sort_by { |row| [ -row[:expected_cents], row[:category] ] }
      end

      # What is still open from the months before the current one: a bill
      # nobody marked as paid, an installment past its due date.
      def overdue
        bills = (1..LOOKBACK_MONTHS).filter_map do |back|
          month = @this_month << back
          open = items_in(month).select { |item| item.open?(@today) }
          { month: month, count: open.size, cents: open.sum(&:amount_cents) } if open.any?
        end
        late = Installment.with_paid.open.where(installments: { due_on: ...@this_month }).to_a
        {
          bills: bills.reverse,
          installments: { count: late.size, cents: late.sum(&:remaining_cents) }
        }
      end

      # The expected spending of the next twelve months, from the current one.
      def outlook
        months = Array.new(OUTLOOK_MONTHS) { |index| @this_month >> index }
        wedding = Installment.where(due_on: months.first..months.last.end_of_month)
          .group(Arel.sql("date_trunc('month', due_on)::date")).sum(:amount_cents)
          .transform_keys(&:to_date)
        months.map do |month|
          bills = items_in(month).sum(&:amount_cents)
          { month: month, bills_cents: bills, wedding_cents: wedding.fetch(month, 0),
            total_cents: bills + wedding.fetch(month, 0) }
        end
      end
    end
    private_constant :Report
  end
end
