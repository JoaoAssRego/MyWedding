require "test_helper"

# The proof behind "one tenant cannot read another's data". Each layer is
# tested on its own, so a test only passes if THAT layer holds — not because
# another one happened to cover for it.
class TenantIsolationTest < ActiveSupport::TestCase
  # Tables that carry a wedding_id but are read before a tenant is known
  # (logging in, accepting an invitation), so they are not behind RLS.
  WITHOUT_RLS = %w[memberships sessions invitations].freeze

  setup do
    @ana, = create_wedding(name: "Ana & Bruno")
    @carla, = create_wedding(name: "Carla & Davi")
    in_wedding(@ana) { create_category(name: "Buffet da Ana") }
    in_wedding(@carla) { create_category(name: "Buffet da Carla") }
  end

  # A statement the database refuses aborts the transaction it runs in. The
  # savepoint keeps the damage inside the block, so the test can go on.
  def refused(&)
    ApplicationRecord.transaction(requires_new: true, &)
  end

  # --- layer 3: row level security -----------------------------------------

  test "the database role cannot bypass row level security" do
    bypasses = ApplicationRecord.connection.select_value(
      "SELECT rolsuper OR rolbypassrls FROM pg_roles WHERE rolname = current_user"
    )

    assert_equal false, bypasses, "RLS tests prove nothing when the role bypasses RLS"
  end

  test "every tenant table has row level security enabled and forced" do
    rows = ApplicationRecord.connection.select_rows(<<~SQL)
      SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity
      FROM pg_class c
      JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'wedding_id' AND NOT a.attisdropped
      WHERE c.relkind = 'r' AND c.relnamespace = 'public'::regnamespace
    SQL
    tenant_tables = rows.reject { |(name, _, _)| WITHOUT_RLS.include?(name) }

    assert_operator tenant_tables.size, :>=, 16
    tenant_tables.each do |(name, enabled, forced)|
      assert enabled, "#{name} has a wedding_id but row level security is off"
      assert forced, "#{name} does not FORCE row level security: the table owner would bypass it"
    end
  end

  test "RLS alone hides the other wedding, even from a query with no scope" do
    in_wedding(@ana) do
      # unscoped removes the application filter: only the database is left.
      assert_equal [ "Buffet da Ana" ], Category.unscoped.pluck(:name)
    end
  end

  test "RLS alone hides the other wedding from raw SQL" do
    in_wedding(@carla) do
      names = ApplicationRecord.connection.select_values("SELECT name FROM categories")

      assert_equal [ "Buffet da Carla" ], names
    end
  end

  test "without a tenant no row is visible" do
    assert_equal 0, Category.unscoped.count
  end

  test "without a tenant no row can be written" do
    error = assert_raises(ActiveRecord::StatementInvalid) do
      refused { Category.unscoped.new(name: "Sem dono", wedding_id: @ana.id).save(validate: false) }
    end
    assert_match "row-level security", error.message
  end

  test "a row cannot be written into another wedding" do
    in_wedding(@ana) do
      error = assert_raises(ActiveRecord::StatementInvalid) do
        refused { Category.unscoped.new(name: "Invasora", wedding_id: @carla.id).save(validate: false) }
      end
      assert_match "row-level security", error.message
    end
  end

  test "a row cannot be moved to another wedding" do
    in_wedding(@ana) do
      category = Category.first
      error = assert_raises(ActiveRecord::StatementInvalid) do
        refused { category.update_column(:wedding_id, @carla.id) }
      end
      assert_match "row-level security", error.message
    end
  end

  test "a child row cannot point at a parent of another wedding" do
    foreign_category = in_wedding(@carla) { Category.first }

    in_wedding(@ana) do
      vendor = Vendor.new(name: "Fornecedor", wedding_id: @ana.id, category_id: foreign_category.id)
      error = assert_raises(ActiveRecord::InvalidForeignKey) { refused { vendor.save(validate: false) } }
      assert_match "fk_vendors_category_id", error.message
    end
  end

  test "the tenant does not leak out of the block" do
    in_wedding(@ana) { assert_equal @ana.id, Tenant.current_id }

    assert_nil Tenant.current_id
    assert_nil Current.wedding
  end

  test "nested blocks restore the outer tenant" do
    in_wedding(@ana) do
      in_wedding(@carla) { assert_equal [ "Buffet da Carla" ], Category.unscoped.pluck(:name) }

      assert_equal @ana.id, Tenant.current_id
      assert_equal @ana, Current.wedding
      assert_equal [ "Buffet da Ana" ], Category.unscoped.pluck(:name)
    end
  end

  test "a failure inside the block does not leave the tenant set" do
    assert_raises(RuntimeError) { in_wedding(@ana) { raise "boom" } }

    assert_nil Tenant.current_id
    assert_nil Current.wedding
  end

  # --- layer 2: application scope --------------------------------------------

  test "the model filters by the current wedding in the SQL it generates" do
    Current.wedding = @ana

    assert_match(/"categories"."wedding_id" = #{@ana.id}\b/, Category.all.to_sql)
  end

  test "the model stamps the current wedding on new rows" do
    in_wedding(@ana) { assert_equal @ana.id, Category.create!(name: "Flores").wedding_id }
  end

  test "an id of another wedding is not found" do
    foreign = in_wedding(@carla) { Category.first }

    in_wedding(@ana) { assert_raises(ActiveRecord::RecordNotFound) { Category.find(foreign.id) } }
  end
end
