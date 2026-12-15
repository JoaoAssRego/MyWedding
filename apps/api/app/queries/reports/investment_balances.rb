module Reports
  # How much each investment holds on a given day, and how much of that it
  # earned by itself.
  #
  # Unlike an account, an investment has no snapshot to start from: its ledger
  # is complete. Every deposit and withdrawal is a decision of the couple, and
  # the yield is written down each time they read the value at the bank.
  module InvestmentBalances
    SQL = <<~SQL.freeze
      SELECT
        i.id AS investment_id,
        COALESCE(SUM(CASE e.kind WHEN 'withdrawal' THEN -e.amount_cents ELSE e.amount_cents END), 0) AS balance_cents,
        COALESCE(SUM(e.amount_cents) FILTER (WHERE e.kind = 'yield'), 0) AS earned_cents,
        MAX(e.occurred_on) FILTER (WHERE e.kind = 'yield') AS valued_on
      FROM investments i
      LEFT JOIN investment_entries e ON e.investment_id = i.id AND e.occurred_on <= :on
      WHERE i.wedding_id = :wedding_id
      GROUP BY i.id
    SQL

    Balance = Data.define(:balance_cents, :earned_cents, :valued_on)

    # { investment_id => Balance }
    def self.call(wedding:, on: Date.current)
      Sql.rows(SQL, wedding_id: wedding.id, on: on).to_h do |row|
        [ row["investment_id"], Balance.new(balance_cents: row["balance_cents"].to_i,
          earned_cents: row["earned_cents"].to_i, valued_on: row["valued_on"]&.to_date) ]
      end
    end
  end
end
