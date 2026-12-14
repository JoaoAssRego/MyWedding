module Reports
  # The balance of each account on a given day.
  #
  # A balance is never stored. It starts from the latest snapshot on or before
  # the day (a fact read from the bank) and adds what moved after it: deposits,
  # withdrawals and payments. Without a snapshot it starts from zero. Yield is
  # never added here — the next snapshot is what brings real yield in.
  module AccountBalances
    SQL = <<~SQL.freeze
      WITH latest_snapshot AS (
        SELECT DISTINCT ON (account_id) account_id, observed_on, balance_cents
        FROM balance_snapshots
        WHERE wedding_id = :wedding_id AND observed_on <= :on
        ORDER BY account_id, observed_on DESC
      )
      SELECT
        a.id AS account_id,
        s.observed_on AS snapshot_on,
        COALESCE(s.balance_cents, 0)
          + COALESCE((
              SELECT SUM(CASE e.kind WHEN 'deposit' THEN e.amount_cents ELSE -e.amount_cents END)
              FROM account_entries e
              WHERE e.account_id = a.id
                AND e.occurred_on <= :on
                AND (s.observed_on IS NULL OR e.occurred_on > s.observed_on)
            ), 0)
          - COALESCE((
              SELECT SUM(p.amount_cents)
              FROM payments p
              WHERE p.account_id = a.id
                AND p.paid_on <= :on
                AND (s.observed_on IS NULL OR p.paid_on > s.observed_on)
            ), 0) AS balance_cents
      FROM accounts a
      LEFT JOIN latest_snapshot s ON s.account_id = a.id
      WHERE a.wedding_id = :wedding_id
    SQL

    Balance = Data.define(:balance_cents, :snapshot_on)

    # { account_id => Balance }
    def self.call(wedding:, on: Date.current)
      Sql.rows(SQL, wedding_id: wedding.id, on: on).to_h do |row|
        [ row["account_id"], Balance.new(balance_cents: row["balance_cents"].to_i, snapshot_on: row["snapshot_on"]) ]
      end
    end
  end
end
