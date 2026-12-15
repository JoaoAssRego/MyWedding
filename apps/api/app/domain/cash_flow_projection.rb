# frozen_string_literal: true

# Answers the question the whole project exists for: does the money saved,
# plus what will be set aside, cover every bill due before the wedding day?
#
# Pure: receives balances, contributions, rates and dues, and walks month by
# month. Each month, in order:
#
#   1. yield on the balance each holding opened the month with;
#   2. the planned monthly contribution of each holding;
#   3. the installments due, taken first from the holding with the lowest
#      rate — money stays where it earns the most for as long as possible.
#
# A holding is one place the money is: the cash of an account, or one
# investment. When the holdings cannot cover a month, the shortfall goes
# negative on the lowest-rate one and the month is flagged. That is the "you will run out
# of cash in April even though the total looks fine" the README talks about.
class CashFlowProjection
  Holding = Data.define(:id, :balance_cents, :monthly_contribution_cents, :daily_rate)
  Month = Data.define(:month, :opening_cents, :contributions_cents, :yield_cents, :due_cents, :closing_cents) do
    def shortfall? = closing_cents.negative?
  end
  Result = Data.define(:months, :covered, :first_shortfall_month, :lowest_balance_cents,
    :total_due_cents, :total_contributions_cents, :total_yield_cents, :final_balance_cents)

  # holdings: [Holding]; dues_by_month: { Date (first of month) => cents };
  # today: Date; through: Date (last month to project, any day in it).
  #
  # The current month is partial: yield counts only the business days left,
  # and this month's contribution is assumed to be already in the balance.
  def self.call(holdings:, dues_by_month:, today:, through:)
    new(holdings:, dues_by_month:, today:, through:).call
  end

  def initialize(holdings:, dues_by_month:, today:, through:)
    @balances = holdings.to_h { |holding| [ holding.id, holding.balance_cents ] }
    @holdings = holdings.sort_by { |holding| [ holding.daily_rate, holding.id ] }
    @dues_by_month = dues_by_month
    @today = today
    @through = through
    # Dues that nothing could absorb, when there is no holding at all.
    @uncovered_cents = 0
  end

  def call
    months = month_starts.map { |month_start| project_month(month_start) }

    Result.new(
      months: months,
      covered: months.none?(&:shortfall?),
      first_shortfall_month: months.find(&:shortfall?)&.month,
      lowest_balance_cents: months.map(&:closing_cents).min || total_balance,
      total_due_cents: months.sum(&:due_cents),
      total_contributions_cents: months.sum(&:contributions_cents),
      total_yield_cents: months.sum(&:yield_cents),
      final_balance_cents: months.last&.closing_cents || total_balance
    )
  end

  private

  def month_starts
    first = month_start_of(@today)
    last = [ month_start_of(@through), first ].max
    count = ((last.year - first.year) * 12) + (last.month - first.month) + 1
    Array.new(count) { |index| first >> index }
  end

  def project_month(month_start)
    current = month_start == month_start_of(@today)
    opening = total_balance
    month_end = Date.new(month_start.year, month_start.month, -1)
    yielded = apply_yield(from: current ? @today : month_start - 1, to: month_end)
    contributed = current ? 0 : apply_contributions
    due = @dues_by_month.fetch(month_start, 0)
    withdraw(due)

    Month.new(month: month_start, opening_cents: opening, contributions_cents: contributed,
      yield_cents: yielded, due_cents: due, closing_cents: total_balance)
  end

  def apply_yield(from:, to:)
    business_days = BusinessCalendar.business_days_between(from, to)
    @holdings.sum do |holding|
      earned = YieldRate.yield_cents(
        balance_cents: @balances[holding.id], daily_rate: holding.daily_rate, business_days: business_days
      )
      @balances[holding.id] += earned
      earned
    end
  end

  def apply_contributions
    @holdings.sum do |holding|
      @balances[holding.id] += holding.monthly_contribution_cents
      holding.monthly_contribution_cents
    end
  end

  def withdraw(amount)
    remaining = amount
    @holdings.each do |holding|
      break if remaining.zero?

      taken = [ [ @balances[holding.id], 0 ].max, remaining ].min
      @balances[holding.id] -= taken
      remaining -= taken
    end
    return if remaining.zero?

    if @holdings.empty?
      @uncovered_cents += remaining
    else
      @balances[@holdings.first.id] -= remaining
    end
  end

  def total_balance
    @balances.values.sum - @uncovered_cents
  end

  def month_start_of(date)
    Date.new(date.year, date.month, 1)
  end
end
