module Reports
  # Planned vs contracted vs paid, per category: three different numbers.
  #
  #   planned     what the couple intends to spend (budget lines)
  #   contracted  what was signed with vendors (contract totals)
  #   paid        what actually left the accounts: allocations to installments
  #               of the category's contracts, plus direct expenses (the part
  #               of a payment not allocated to any installment)
  #
  # "committed" is contracted plus direct expenses: money already spoken for.
  # Comparing it with planned shows the overspend before it is paid.
  module Budget
    SQL = <<~SQL.freeze
      WITH planned AS (
        SELECT category_id, SUM(planned_cents) AS cents
        FROM budget_lines WHERE wedding_id = :wedding_id GROUP BY category_id
      ),
      contracted AS (
        SELECT category_id, SUM(total_cents) AS cents, COUNT(*) AS contracts_count
        FROM contracts WHERE wedding_id = :wedding_id GROUP BY category_id
      ),
      allocated AS (
        SELECT c.category_id, SUM(pa.amount_cents) AS cents
        FROM payment_allocations pa
        JOIN installments i ON i.id = pa.installment_id
        JOIN contracts c ON c.id = i.contract_id
        WHERE pa.wedding_id = :wedding_id
        GROUP BY c.category_id
      ),
      direct AS (
        SELECT p.category_id, SUM(p.amount_cents - COALESCE(a.cents, 0)) AS cents
        FROM payments p
        LEFT JOIN (
          SELECT payment_id, SUM(amount_cents) AS cents FROM payment_allocations GROUP BY payment_id
        ) a ON a.payment_id = p.id
        WHERE p.wedding_id = :wedding_id
        GROUP BY p.category_id
      )
      SELECT
        c.id AS category_id,
        c.name,
        COALESCE(planned.cents, 0) AS planned_cents,
        COALESCE(contracted.cents, 0) AS contracted_cents,
        COALESCE(contracted.contracts_count, 0) AS contracts_count,
        COALESCE(allocated.cents, 0) AS allocated_cents,
        COALESCE(direct.cents, 0) AS direct_cents
      FROM categories c
      LEFT JOIN planned ON planned.category_id = c.id
      LEFT JOIN contracted ON contracted.category_id = c.id
      LEFT JOIN allocated ON allocated.category_id = c.id
      LEFT JOIN direct ON direct.category_id = c.id
      WHERE c.wedding_id = :wedding_id

      UNION ALL

      SELECT NULL, NULL, 0, 0, 0, 0, direct.cents
      FROM direct
      WHERE direct.category_id IS NULL AND direct.cents > 0

      ORDER BY name NULLS LAST
    SQL

    def self.call(wedding:)
      categories = Sql.rows(SQL, wedding_id: wedding.id).map { |row| build_row(row) }
      { categories: categories, totals: totals(categories) }
    end

    def self.build_row(row)
      contracted = row["contracted_cents"].to_i
      allocated = row["allocated_cents"].to_i
      direct = row["direct_cents"].to_i
      planned = row["planned_cents"].to_i
      {
        category_id: row["category_id"],
        name: row["name"] || "Sem categoria",
        planned_cents: planned,
        contracted_cents: contracted,
        contracts_count: row["contracts_count"].to_i,
        paid_cents: allocated + direct,
        direct_cents: direct,
        outstanding_cents: contracted - allocated,
        committed_cents: contracted + direct,
        # Negative means over budget.
        variance_cents: planned - (contracted + direct)
      }
    end
    private_class_method :build_row

    def self.totals(categories)
      keys = %i[planned_cents contracted_cents paid_cents direct_cents outstanding_cents committed_cents variance_cents]
      keys.index_with { |key| categories.sum { |category| category[key] } }
    end
    private_class_method :totals
  end
end
