# Shared by every migration that creates a table holding tenant data.
#
# A tenant table gets three things from the database itself:
#
# 1. wedding_id NOT NULL with a foreign key to weddings;
# 2. a unique index on (wedding_id, id), so children can point at it with a
#    composite foreign key and can never reference a row of another wedding;
# 3. row level security, forced even for the table owner, with one policy:
#    a row is visible and writable only when its wedding_id is the tenant of
#    the current transaction (see current_wedding_id() in the first migration).
module TenantTables
  def create_tenant_table(name, timestamps: true, **options)
    create_table(name, **options) do |t|
      t.bigint :wedding_id, null: false
      yield t
      t.timestamps if timestamps
      t.index %i[wedding_id id], unique: true, name: "index_#{name}_on_wedding_id_and_id"
    end
    add_foreign_key name, :weddings

    reversible do |dir|
      dir.up do
        execute <<~SQL
          ALTER TABLE #{name} ENABLE ROW LEVEL SECURITY;
          ALTER TABLE #{name} FORCE ROW LEVEL SECURITY;
          CREATE POLICY tenant_isolation ON #{name}
            USING (wedding_id = current_wedding_id())
            WITH CHECK (wedding_id = current_wedding_id());
        SQL
      end
    end
  end

  # Composite foreign key: the child row must belong to the same wedding as
  # the row it points to. Without on_delete the key is NO ACTION: deleting a
  # row that is still referenced fails at the end of the statement.
  def add_tenant_foreign_key(from, to, column:, on_delete: nil)
    add_foreign_key from, to,
      column: [ :wedding_id, column ], primary_key: %i[wedding_id id],
      on_delete: on_delete, name: "fk_#{from}_#{column}"
    add_index from, column, name: "index_#{from}_on_#{column}"
  end
end
