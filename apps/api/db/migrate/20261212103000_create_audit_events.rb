require_relative "support/tenant_tables"

# Who changed what, and when. Append-only: a trigger refuses UPDATE and DELETE,
# so not even the application can rewrite the log.
class CreateAuditEvents < ActiveRecord::Migration[8.1]
  include TenantTables

  def change
    create_tenant_table :audit_events, timestamps: false do |t|
      t.references :user, foreign_key: true
      t.text :action, null: false
      t.text :auditable_type, null: false
      t.bigint :auditable_id, null: false
      t.text :summary
      t.jsonb :changeset, null: false, default: {}
      t.text :request_id
      t.datetime :created_at, null: false
      t.index %i[wedding_id created_at]
      t.index %i[auditable_type auditable_id]
      t.check_constraint "action IN ('create', 'update', 'destroy')", name: "audit_events_action_check"
    end

    reversible do |dir|
      dir.up do
        execute <<~SQL
          CREATE FUNCTION forbid_audit_event_changes() RETURNS trigger
          LANGUAGE plpgsql AS $$
          BEGIN
            RAISE EXCEPTION 'audit_events is append-only'
              USING ERRCODE = 'check_violation', CONSTRAINT = 'audit_events_append_only';
          END
          $$;

          CREATE TRIGGER audit_events_append_only
            BEFORE UPDATE OR DELETE ON audit_events
            FOR EACH ROW EXECUTE FUNCTION forbid_audit_event_changes();
        SQL
      end
      dir.down do
        execute <<~SQL
          DROP TRIGGER audit_events_append_only ON audit_events;
          DROP FUNCTION forbid_audit_event_changes();
        SQL
      end
    end
  end
end
