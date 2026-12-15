module Reports
  # Collects what the projection needs from the database and hands it to
  # CashFlowProjection, which is pure. Past and present are facts (balances,
  # open installments); only the future is estimated.
  module CashFlow
    MAX_MONTHS = 60
    DEFAULT_MONTHS = 12

    DUES_SQL = <<~SQL.freeze
      SELECT date_trunc('month', GREATEST(i.due_on, :today))::date AS month,
             SUM(i.amount_cents - COALESCE(paid.cents, 0)) AS cents
      FROM installments i
      LEFT JOIN (
        SELECT installment_id, SUM(amount_cents) AS cents FROM payment_allocations GROUP BY installment_id
      ) paid ON paid.installment_id = i.id
      WHERE i.wedding_id = :wedding_id
        AND i.amount_cents > COALESCE(paid.cents, 0)
      GROUP BY 1
      ORDER BY 1
    SQL

    def self.call(wedding:, today: Date.current)
      cdi = Cdi.call(wedding: wedding, today: today)
      holdings = holdings(wedding, today, cdi)
      # An overdue installment is still owed: GREATEST moves it to this month.
      dues = Sql.rows(DUES_SQL, wedding_id: wedding.id, today: today).to_h do |row|
        [ row["month"].to_date, row["cents"].to_i ]
      end

      projection = CashFlowProjection.call(
        holdings: holdings, dues_by_month: dues, today: today, through: horizon(wedding, dues, today)
      )
      { projection: projection, cdi: cdi, opening_balance_cents: holdings.sum(&:balance_cents) }
    end

    # Every place the money is: the cash of each active account, which neither
    # yields nor grows by itself, and each investment held in one of them.
    # The ids sort the cash before the investments, so between two holdings
    # with the same rate the projection spends the cash first.
    def self.holdings(wedding, today, cdi)
      accounts = Account.active.order(:id).to_a
      cash = AccountBalances.call(wedding: wedding, on: today)
      invested = InvestmentBalances.call(wedding: wedding, on: today)

      accounts.map do |account|
        CashFlowProjection::Holding.new(
          id: "account-#{account.id}", balance_cents: cash.fetch(account.id).balance_cents,
          monthly_contribution_cents: 0, daily_rate: 0.0
        )
      end + Investment.active.where(account_id: accounts.map(&:id)).order(:id).map do |investment|
        CashFlowProjection::Holding.new(
          id: "investment-#{investment.id}",
          balance_cents: invested.fetch(investment.id).balance_cents,
          monthly_contribution_cents: investment.monthly_contribution_cents,
          daily_rate: YieldRate.daily(
            yield_kind: investment.yield_kind, rate_bps: investment.yield_rate_bps, cdi_daily_rate: cdi.daily_rate
          )
        )
      end
    end
    private_class_method :holdings

    # Through the wedding month or the last open installment, whichever is
    # later; a year when there is neither.
    def self.horizon(wedding, dues, today)
      candidates = [ wedding.wedding_date, dues.keys.max ].compact.select { |date| date >= today.beginning_of_month }
      last = candidates.max || (today >> (DEFAULT_MONTHS - 1))
      [ last, today >> (MAX_MONTHS - 1) ].min
    end
    private_class_method :horizon
  end
end
